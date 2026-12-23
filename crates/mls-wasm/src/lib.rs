// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

//! CapeTown MLS bindings.
//!
//! One `MlsClient` per device. It owns the OpenMLS provider (crypto + storage)
//! and the device signature key. All group state lives in the provider's
//! storage map, which `export_state` / `MlsClient::restore` serialize so the
//! JS side can persist it (encrypted) in IndexedDB.

use js_sys::{Array, Object, Reflect, Uint8Array};
use openmls::prelude::{*, tls_codec as _};
use openmls_basic_credential::SignatureKeyPair;
use openmls_rust_crypto::OpenMlsRustCrypto;
use openmls_traits::OpenMlsProvider;
use tls_codec::{Deserialize as _, Serialize as _};
use wasm_bindgen::prelude::*;

/// Classical ciphersuite: X25519 + ChaCha20-Poly1305 + SHA-256 + Ed25519.
/// The call screen writes these names out (engine.groupCrypto in apps/web/src/lib/engine.ts): change both together.
const CLASSICAL: Ciphersuite =
    Ciphersuite::MLS_128_DHKEMX25519_CHACHA20POLY1305_SHA256_Ed25519;
/// Hybrid post-quantum ciphersuite: X-Wing (ML-KEM-768 + X25519) + AES-256-GCM + SHA-384 + Ed25519.
/// The key exchange stays secure if either ML-KEM or X25519 holds. Signatures are still classical.
/// The ciphersuite of a group never changes, so a chat moves to this one by getting a new group.
const POST_QUANTUM: Ciphersuite =
    Ciphersuite::MLS_128_MLKEM768X25519_AES256GCM_SHA384_Ed25519;

fn suite(pq: bool) -> Ciphersuite {
    if pq { POST_QUANTUM } else { CLASSICAL }
}

/// Only these two suites are ever accepted, whatever the library supports.
fn allowed(cs: Ciphersuite) -> Result<Ciphersuite, JsError> {
    if cs == CLASSICAL || cs == POST_QUANTUM {
        Ok(cs)
    } else {
        Err(JsError::new("ciphersuite not allowed"))
    }
}
const STATE_MAGIC: &[u8; 4] = b"CTM1";

fn err<E: std::fmt::Debug>(e: E) -> JsError {
    JsError::new(&format!("{e:?}"))
}

fn set(obj: &Object, key: &str, val: impl Into<JsValue>) {
    let _ = Reflect::set(obj, &JsValue::from_str(key), &val.into());
}

fn bytes(v: &[u8]) -> Uint8Array {
    Uint8Array::from(v)
}

fn ser(msg: &MlsMessageOut) -> Result<Vec<u8>, JsError> {
    msg.tls_serialize_detached().map_err(err)
}

fn identity_of(cred: &Credential) -> String {
    BasicCredential::try_from(cred.clone())
        .map(|b| String::from_utf8_lossy(b.identity()).into_owned())
        .unwrap_or_default()
}

#[wasm_bindgen]
pub struct MlsClient {
    provider: OpenMlsRustCrypto,
    signer: SignatureKeyPair,
    credential: CredentialWithKey,
    identity: String,
}

#[wasm_bindgen]
impl MlsClient {
    /// Create a fresh device. `identity` is the credential identity, e.g. "userId:deviceId".
    #[wasm_bindgen(constructor)]
    pub fn new(identity: &str) -> Result<MlsClient, JsError> {
        let provider = OpenMlsRustCrypto::default();
        let signer = SignatureKeyPair::new(SignatureScheme::ED25519).map_err(err)?;
        signer.store(provider.storage()).map_err(err)?;
        Ok(Self::assemble(provider, signer, identity))
    }

    /// Restore a device from `export_state` output.
    pub fn restore(state: &[u8], identity: &str, signature_public_key: &[u8]) -> Result<MlsClient, JsError> {
        let provider = OpenMlsRustCrypto::default();
        import_storage(&provider, state)?;
        let signer = SignatureKeyPair::read(provider.storage(), signature_public_key, SignatureScheme::ED25519)
            .ok_or_else(|| JsError::new("signature key not found in state"))?;
        Ok(Self::assemble(provider, signer, identity))
    }

    fn assemble(provider: OpenMlsRustCrypto, signer: SignatureKeyPair, identity: &str) -> MlsClient {
        let credential = CredentialWithKey {
            credential: BasicCredential::new(identity.as_bytes().to_vec()).into(),
            signature_key: signer.public().into(),
        };
        MlsClient { provider, signer, credential, identity: identity.to_string() }
    }

    #[wasm_bindgen(getter)]
    pub fn identity(&self) -> String {
        self.identity.clone()
    }

    /// Signs a certificate for another device of the same user with this device's signature key.
    /// The signed bytes always start with a fixed label, so this can never be used to sign anything else:
    /// "capetown-device-cert-v2:" + user id + ":" + the new device's signature key + ":" + this device's id.
    #[wasm_bindgen(js_name = signDeviceCert)]
    pub fn sign_device_cert(&self, new_device_signature_key: &[u8]) -> Result<Vec<u8>, JsError> {
        use openmls_traits::signatures::Signer;
        let (user, device) = self.identity.split_once(':').ok_or_else(|| JsError::new("bad identity"))?;
        if new_device_signature_key.len() != 32 || new_device_signature_key == self.signer.public() {
            return Err(JsError::new("bad device key"));
        }
        let mut msg = format!("capetown-device-cert-v2:{user}:").into_bytes();
        msg.extend_from_slice(new_device_signature_key);
        msg.extend_from_slice(format!(":{device}").as_bytes());
        self.signer.sign(&msg).map_err(|e| JsError::new(&format!("{e:?}")))
    }

    /// Signs a channel's list of owner and admins with this device's signature key, so that every member can
    /// check it came from the owner whoever passes it on. The signed bytes always start with a fixed label of
    /// their own: "capetown-channel-v1:" + user id + ":" + this device's id + ":" + the text given.
    #[wasm_bindgen(js_name = signChannelCharter)]
    pub fn sign_channel_charter(&self, body: &str) -> Result<Vec<u8>, JsError> {
        use openmls_traits::signatures::Signer;
        let (user, device) = self.identity.split_once(':').ok_or_else(|| JsError::new("bad identity"))?;
        if body.len() > 16_384 {
            return Err(JsError::new("charter too long"));
        }
        let msg = format!("capetown-channel-v1:{user}:{device}:{body}").into_bytes();
        self.signer.sign(&msg).map_err(|e| JsError::new(&format!("{e:?}")))
    }

    #[wasm_bindgen(getter, js_name = signaturePublicKey)]
    pub fn signature_public_key(&self) -> Uint8Array {
        bytes(self.signer.public())
    }

    /// Serialize the whole storage map (all groups, key package private keys, signer).
    #[wasm_bindgen(js_name = exportState)]
    pub fn export_state(&self) -> Vec<u8> {
        let map = self.provider.storage().values.read().unwrap();
        let mut out = Vec::with_capacity(1024);
        out.extend_from_slice(STATE_MAGIC);
        out.extend_from_slice(&(map.len() as u32).to_be_bytes());
        for (k, v) in map.iter() {
            out.extend_from_slice(&(k.len() as u32).to_be_bytes());
            out.extend_from_slice(k);
            out.extend_from_slice(&(v.len() as u32).to_be_bytes());
            out.extend_from_slice(v);
        }
        out
    }

    /// Generate `count` KeyPackages, each serialized as an MLSMessage.
    /// `pq` picks the hybrid post-quantum suite (default: the classical one).
    #[wasm_bindgen(js_name = keyPackages)]
    pub fn key_packages(&self, count: u32, pq: Option<bool>) -> Result<Array, JsError> {
        let cs = suite(pq.unwrap_or(false));
        let arr = Array::new();
        for _ in 0..count {
            let bundle = KeyPackage::builder()
                .build(cs, &self.provider, &self.signer, self.credential.clone())
                .map_err(err)?;
            let msg = MlsMessageOut::from(bundle.key_package().clone());
            arr.push(&bytes(&ser(&msg)?));
        }
        Ok(arr)
    }

    /// Inspect a serialized KeyPackage without importing it: returns
    /// `{ identity, signatureKey, pq }` after verifying its signature.
    #[wasm_bindgen(js_name = inspectKeyPackage)]
    pub fn inspect_key_package(&self, kp: &[u8]) -> Result<Object, JsError> {
        let kp = parse_key_package(&self.provider, kp)?;
        let o = Object::new();
        set(&o, "identity", identity_of(kp.leaf_node().credential()));
        set(&o, "signatureKey", bytes(kp.leaf_node().signature_key().as_slice()));
        set(&o, "pq", kp.ciphersuite() == POST_QUANTUM);
        Ok(o)
    }

    #[wasm_bindgen(js_name = hasGroup)]
    pub fn has_group(&self, group_id: &str) -> bool {
        self.load(group_id).is_ok()
    }

    /// True when the group uses the hybrid post-quantum suite.
    #[wasm_bindgen(js_name = isPq)]
    pub fn is_pq(&self, group_id: &str) -> Result<bool, JsError> {
        Ok(self.load(group_id)?.ciphersuite() == POST_QUANTUM)
    }

    /// Creates a group. `pq` picks the hybrid post-quantum suite (default: the classical one).
    #[wasm_bindgen(js_name = createGroup)]
    pub fn create_group(&self, group_id: &str, pq: Option<bool>) -> Result<(), JsError> {
        let config = MlsGroupCreateConfig::builder()
            .ciphersuite(suite(pq.unwrap_or(false)))
            .use_ratchet_tree_extension(true)
            .max_past_epochs(3)
            .sender_ratchet_configuration(SenderRatchetConfiguration::new(20, 2000))
            .build();
        MlsGroup::new_with_group_id(
            &self.provider,
            &self.signer,
            &config,
            GroupId::from_slice(group_id.as_bytes()),
            self.credential.clone(),
        )
        .map_err(err)?;
        Ok(())
    }

    /// Commit adding the given KeyPackages. Returns `{ commit, welcome }`.
    /// The commit stays pending until `mergePending` (server accepted) or `clearPending`.
    #[wasm_bindgen(js_name = addMembers)]
    pub fn add_members(&self, group_id: &str, key_packages: Array) -> Result<Object, JsError> {
        let mut group = self.load(group_id)?;
        let kps = key_packages
            .iter()
            .map(|v| parse_key_package(&self.provider, &Uint8Array::new(&v).to_vec()))
            .collect::<Result<Vec<_>, _>>()?;
        let (commit, welcome, _) = group.add_members(&self.provider, &self.signer, &kps).map_err(err)?;
        let o = Object::new();
        set(&o, "commit", bytes(&ser(&commit)?));
        set(&o, "welcome", bytes(&ser(&welcome)?));
        Ok(o)
    }

    /// Commit removing every leaf whose credential identity is in `identities`.
    #[wasm_bindgen(js_name = removeMembers)]
    pub fn remove_members(&self, group_id: &str, identities: Vec<String>) -> Result<Vec<u8>, JsError> {
        let mut group = self.load(group_id)?;
        let leaves: Vec<LeafNodeIndex> = group
            .members()
            .filter(|m| identities.contains(&identity_of(&m.credential)))
            .map(|m| m.index)
            .collect();
        if leaves.is_empty() {
            return Err(JsError::new("no matching members"));
        }
        let (commit, _, _) = group.remove_members(&self.provider, &self.signer, &leaves).map_err(err)?;
        ser(&commit)
    }

    /// Commit a leaf key update (post-compromise security healing).
    #[wasm_bindgen(js_name = selfUpdate)]
    pub fn self_update(&self, group_id: &str) -> Result<Vec<u8>, JsError> {
        let mut group = self.load(group_id)?;
        let bundle = group
            .self_update(&self.provider, &self.signer, LeafNodeParameters::default())
            .map_err(err)?;
        ser(bundle.commit())
    }

    #[wasm_bindgen(js_name = mergePending)]
    pub fn merge_pending(&self, group_id: &str) -> Result<(), JsError> {
        let mut group = self.load(group_id)?;
        group.merge_pending_commit(&self.provider).map_err(err)
    }

    #[wasm_bindgen(js_name = clearPending)]
    pub fn clear_pending(&self, group_id: &str) -> Result<(), JsError> {
        let mut group = self.load(group_id)?;
        group.clear_pending_commit(self.provider.storage()).map_err(err)
    }

    /// Join from a Welcome. Returns the group id.
    pub fn join(&self, welcome: &[u8]) -> Result<String, JsError> {
        let msg = MlsMessageIn::tls_deserialize_exact(welcome).map_err(err)?;
        let welcome = match msg.extract() {
            MlsMessageBodyIn::Welcome(w) => w,
            _ => return Err(JsError::new("not a welcome")),
        };
        let config = MlsGroupJoinConfig::builder()
            .use_ratchet_tree_extension(true)
            .max_past_epochs(3)
            .sender_ratchet_configuration(SenderRatchetConfiguration::new(20, 2000))
            .build();
        let group = StagedWelcome::new_from_welcome(&self.provider, &config, welcome, None)
            .map_err(err)?
            .into_group(&self.provider)
            .map_err(err)?;
        if allowed(group.ciphersuite()).is_err() {
            let mut group = group;
            group.delete(self.provider.storage()).map_err(err)?;
            return Err(JsError::new("ciphersuite not allowed"));
        }
        Ok(String::from_utf8_lossy(group.group_id().as_slice()).into_owned())
    }

    /// Encrypt an application message.
    pub fn encrypt(&self, group_id: &str, plaintext: &[u8]) -> Result<Vec<u8>, JsError> {
        let mut group = self.load(group_id)?;
        let msg = group.create_message(&self.provider, &self.signer, plaintext).map_err(err)?;
        ser(&msg)
    }

    /// Group id of a serialized protocol message (without decrypting it).
    #[wasm_bindgen(js_name = groupIdOf)]
    pub fn group_id_of(message: &[u8]) -> Result<String, JsError> {
        let msg = MlsMessageIn::tls_deserialize_exact(message).map_err(err)?;
        let pm: ProtocolMessage = msg.try_into_protocol_message().map_err(err)?;
        Ok(String::from_utf8_lossy(pm.group_id().as_slice()).into_owned())
    }

    /// Process an incoming protocol message.
    /// Returns `{ kind: "application"|"commit"|"proposal"|"own", data?, sender, epoch, removed? }`.
    pub fn process(&self, message: &[u8]) -> Result<Object, JsError> {
        let msg = MlsMessageIn::tls_deserialize_exact(message).map_err(err)?;
        let pm: ProtocolMessage = msg.try_into_protocol_message().map_err(err)?;
        let gid = String::from_utf8_lossy(pm.group_id().as_slice()).into_owned();
        let mut group = self.load(&gid)?;
        let processed = group.process_message(&self.provider, pm).map_err(err)?;
        let o = Object::new();
        set(&o, "groupId", gid);
        set(&o, "sender", identity_of(processed.credential()));
        match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(app) => {
                set(&o, "kind", "application");
                set(&o, "data", bytes(&app.into_bytes()));
            }
            ProcessedMessageContent::ProposalMessage(p) => {
                group.store_pending_proposal(self.provider.storage(), *p).map_err(err)?;
                set(&o, "kind", "proposal");
            }
            ProcessedMessageContent::ExternalJoinProposalMessage(p) => {
                group.store_pending_proposal(self.provider.storage(), *p).map_err(err)?;
                set(&o, "kind", "proposal");
            }
            ProcessedMessageContent::StagedCommitMessage(staged) => {
                let self_removed = staged.self_removed();
                group.merge_staged_commit(&self.provider, *staged).map_err(err)?;
                set(&o, "kind", "commit");
                set(&o, "removed", self_removed);
            }
            ProcessedMessageContent::OwnPendingCommit => {
                group.merge_pending_commit(&self.provider).map_err(err)?;
                set(&o, "kind", "commit");
                set(&o, "removed", false);
            }
            ProcessedMessageContent::OwnPrivateMessage => {
                set(&o, "kind", "own");
            }
        }
        set(&o, "epoch", group.epoch().as_u64() as f64);
        Ok(o)
    }

    /// Reads an application message of a group the chat has moved away from. Commits and proposals are never
    /// applied here, so such a group can no longer change. Returns `{ kind: "application", data, sender,
    /// signatureKey, groupId }` or `{ kind: "ignored" }`.
    #[wasm_bindgen(js_name = processApplicationOnly)]
    pub fn process_application_only(&self, message: &[u8]) -> Result<Object, JsError> {
        let msg = MlsMessageIn::tls_deserialize_exact(message).map_err(err)?;
        let pm: ProtocolMessage = msg.try_into_protocol_message().map_err(err)?;
        let gid = String::from_utf8_lossy(pm.group_id().as_slice()).into_owned();
        let mut group = self.load(&gid)?;
        let processed = group.process_message(&self.provider, pm).map_err(err)?;
        let o = Object::new();
        set(&o, "groupId", gid);
        let leaf = match processed.sender() {
            Sender::Member(leaf) => Some(*leaf),
            _ => None,
        };
        let sender = identity_of(processed.credential());
        match (processed.into_content(), leaf.and_then(|l| group.member_at(l))) {
            (ProcessedMessageContent::ApplicationMessage(app), Some(member)) => {
                set(&o, "kind", "application");
                set(&o, "sender", sender);
                set(&o, "signatureKey", bytes(&member.signature_key));
                set(&o, "data", bytes(&app.into_bytes()));
            }
            _ => set(&o, "kind", "ignored"),
        }
        Ok(o)
    }

    pub fn epoch(&self, group_id: &str) -> Result<f64, JsError> {
        Ok(self.load(group_id)?.epoch().as_u64() as f64)
    }

    /// `[{ index, identity, signatureKey }]`
    pub fn members(&self, group_id: &str) -> Result<Array, JsError> {
        let group = self.load(group_id)?;
        let arr = Array::new();
        for m in group.members() {
            let o = Object::new();
            set(&o, "index", m.index.u32());
            set(&o, "identity", identity_of(&m.credential));
            set(&o, "signatureKey", bytes(&m.signature_key));
            arr.push(&o);
        }
        Ok(arr)
    }

    /// MLS exporter (RFC 9420 §8.5). Used for call media keys.
    #[wasm_bindgen(js_name = exportSecret)]
    pub fn export_secret(&self, group_id: &str, label: &str, context: &[u8], length: usize) -> Result<Vec<u8>, JsError> {
        let group = self.load(group_id)?;
        group.export_secret(self.provider.crypto(), label, context, length).map(|s| s.as_slice().to_vec()).map_err(err)
    }

    /// Epoch authenticator, for comparing group state out of band.
    #[wasm_bindgen(js_name = epochAuthenticator)]
    pub fn epoch_authenticator(&self, group_id: &str) -> Result<Vec<u8>, JsError> {
        Ok(self.load(group_id)?.epoch_authenticator().as_slice().to_vec())
    }

    #[wasm_bindgen(js_name = deleteGroup)]
    pub fn delete_group(&self, group_id: &str) -> Result<(), JsError> {
        let mut group = self.load(group_id)?;
        group.delete(self.provider.storage()).map_err(err)
    }

    fn load(&self, group_id: &str) -> Result<MlsGroup, JsError> {
        MlsGroup::load(self.provider.storage(), &GroupId::from_slice(group_id.as_bytes()))
            .map_err(err)?
            .ok_or_else(|| JsError::new(&format!("unknown group {group_id}")))
    }
}

fn parse_key_package(provider: &OpenMlsRustCrypto, raw: &[u8]) -> Result<KeyPackage, JsError> {
    let msg = MlsMessageIn::tls_deserialize_exact(raw).map_err(err)?;
    let kp = match msg.extract() {
        MlsMessageBodyIn::KeyPackage(kp) => kp,
        _ => return Err(JsError::new("not a key package")),
    };
    let kp = kp.validate(provider.crypto(), ProtocolVersion::Mls10).map_err(err)?;
    allowed(kp.ciphersuite())?;
    Ok(kp)
}

fn import_storage(provider: &OpenMlsRustCrypto, state: &[u8]) -> Result<(), JsError> {
    let bad = || JsError::new("corrupt MLS state");
    if state.len() < 8 || &state[0..4] != STATE_MAGIC {
        return Err(bad());
    }
    let mut pos = 4;
    let mut take = |n: usize| -> Result<&[u8], JsError> {
        let s = state.get(pos..pos + n).ok_or_else(bad)?;
        pos += n;
        Ok(s)
    };
    let count = u32::from_be_bytes(take(4)?.try_into().unwrap());
    let mut map = provider.storage().values.write().unwrap();
    for _ in 0..count {
        let kl = u32::from_be_bytes(take(4)?.try_into().unwrap()) as usize;
        let k = take(kl)?.to_vec();
        let vl = u32::from_be_bytes(take(4)?.try_into().unwrap()) as usize;
        let v = take(vl)?.to_vec();
        map.insert(k, v);
    }
    Ok(())
}
