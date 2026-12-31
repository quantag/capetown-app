#!/usr/bin/env python3
"""Tests of cluster.py. Run: python3 deploy/cluster/test_cluster.py
The ones that make keys need Docker and the tool's image (docker build -t capetown-pki deploy/cluster); without
them they are skipped and say so."""
import base64
import json
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cluster  # noqa: E402

TOOL = subprocess.run([cluster.DOCKER, 'image', 'inspect', cluster.IMAGE], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0 if os.path.exists(cluster.DOCKER) else False


def cluster_keys():
    r = os.urandom
    return {'root-ed.key': cluster.ED + r(32), 'root-ml.key': cluster.ML87 + r(32), 'sign-ed.key': cluster.ED + r(32), 'sign-ml.key': cluster.ML65 + r(32)}


class Line(unittest.TestCase):
    def test_round_trip_and_slips(self):
        ed, ml = os.urandom(32), os.urandom(32)
        line = cluster.line_of(ed, ml)
        self.assertRegex(line, r'^GCROOT1(-[A-Z2-7]{4}){28}$')
        self.assertEqual(cluster.keys_of(line), (ed, ml))
        self.assertEqual(cluster.keys_of('  ' + line.lower().replace('-', ' \n')), (ed, ml))
        for bad in (line[:-1] + ('A' if line[-1] != 'A' else 'B'), line[:-5], line.replace('GCROOT1', 'GCROOT2'), 'AGE-SECRET-KEY-1' + 'Q' * 58, '', line[:20] + '!' + line[21:]):
            with self.assertRaises(cluster.Stop):
                cluster.keys_of(bad)

    def test_names(self):
        for good in ('gatecape', 'a-b', 'x1-2-3', 'a' * 40):
            self.assertTrue(cluster.NAME.match(good))
        for bad in ('ab', 'A-b', '-ab', 'ab-', 'a b', 'a.b', 'a/b', 'a' * 41, 'имя', 'a\nb', 'a:b', 'a,b'):
            self.assertFalse(cluster.NAME.match(bad), bad)


@unittest.skipUnless(TOOL, 'no Docker or no image capetown-pki here')
class Keys(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.keys = cluster_keys()
        cls.made = cluster.tool('init', {**cls.keys, 'name': 'test-home', 'id': 'ab' * 16, 'generation': 1, 'root-days': 30, 'signing-days': 10})
        m = cls.made
        cls.certs = {c: m[c + '.crt'] for c in cluster.CERTS}
        cls.sk = {'sign-ed.key': cls.keys['sign-ed.key'], 'sign-ml.key': cls.keys['sign-ml.key'], 'sign-ed.crt': m['sign-ed.crt'], 'sign-ml.crt': m['sign-ml.crt']}
        d = {'v': 1, 'name': 'test-home', 'id': 'ab' * 16, 'generation': 1, 'made': 1,
             'fingerprint': cluster.fingerprint(m['root-ed.hash'].decode().strip(), m['root-ml.hash'].decode().strip()),
             'certificates': {c: cls.certs[c].decode() for c in cluster.CERTS}}
        cls.statement = json.dumps(d, sort_keys=True, separators=(',', ':'))
        s = cluster.tool('sign', {**cls.sk, 'text': cluster.SAYS + cls.statement.encode()})
        cls.sig = {'ed25519': s['sig-ed'], 'mldsa65': s['sig-ml']}

    def test_all_checks(self):
        d, told = cluster.looked(self.certs, self.statement, self.sig)
        self.assertEqual(d['name'], 'test-home')
        self.assertEqual(told['root-ml']['algorithm'], 'ML-DSA-87')
        self.assertEqual(told['sign-ml']['algorithm'], 'ML-DSA-65')
        self.assertEqual(told['sign-ml']['signed'], 'ML-DSA-87')
        self.assertEqual(told['sign-ed']['algorithm'], 'ED25519')
        self.assertRegex(told['tool'], r'^OpenSSL 3\.[5-9]')
        # The kinds are demanded, not only read: were another kind wanted, this good cluster would be refused.
        was = cluster.KINDS
        try:
            for c, kind in (('sign-ml', ('ML-DSA-87', 'ML-DSA-87')), ('root-ml', ('ED25519', 'ED25519')), ('sign-ml', ('ML-DSA-65', 'ED25519'))):
                cluster.KINDS = {**was, c: kind}
                with self.assertRaisesRegex(cluster.Stop, 'another kind'):
                    cluster.looked(self.certs, self.statement, self.sig)
        finally:
            cluster.KINDS = was

    def test_root_comes_back_from_its_line(self):
        m = self.keys
        self.assertFalse([n for n in self.made if n.endswith('.key')], 'no key leaves the tool')
        ed, ml = cluster.keys_of(cluster.line_of(m['root-ed.key'][-32:], m['root-ml.key'][-32:]))
        roots = {'root-ed.crt': self.certs['root-ed'], 'root-ml.crt': self.certs['root-ml']}
        self.assertEqual(cluster.tool('check', {**roots, 'root-ed.key': cluster.ED + ed, 'root-ml.key': cluster.ML87 + ml}).get('same', b'').strip(), b'yes')
        self.assertIsNone(cluster.tool('check', {**roots, 'root-ed.key': cluster.ED + bytes(32), 'root-ml.key': cluster.ML87 + ml}).get('same'))
        self.assertIsNone(cluster.tool('check', {**roots, 'root-ed.key': cluster.ED + ed, 'root-ml.key': cluster.ML87 + bytes(32)}).get('same'))

    def bad(self, certs=None, statement=None, sig=None):
        with self.assertRaises(cluster.Stop):
            cluster.looked(certs or self.certs, statement or self.statement, sig or self.sig)

    def test_one_good_half_is_not_enough(self):
        other = cluster.tool('sign', {**self.sk, 'text': b'something else'})
        self.bad(sig={**self.sig, 'mldsa65': other['sig-ml']})
        self.bad(sig={**self.sig, 'ed25519': other['sig-ed']})
        self.bad(statement=self.statement.replace('test-home', 'test-hoax'))

    def test_another_cluster_s_half_is_refused(self):
        # A second cluster with the same name and id: each of its halves is good in itself, and none fits ours.
        m = cluster.tool('init', {**cluster_keys(), 'name': 'test-home', 'id': 'ab' * 16, 'generation': 1, 'root-days': 30, 'signing-days': 10})
        for c in cluster.CERTS:
            certs = {**self.certs, c: m[c + '.crt']}
            d = json.loads(self.statement)
            d['certificates'] = {k: v.decode() for k, v in certs.items()}
            statement = json.dumps(d, sort_keys=True, separators=(',', ':'))
            s = cluster.tool('sign', {**self.sk, 'text': cluster.SAYS + statement.encode()})
            self.bad(certs=certs, statement=statement, sig={'ed25519': s['sig-ed'], 'mldsa65': s['sig-ml']})

    def test_two_classical_halves_are_no_pair(self):
        # A "cluster" whose post-quantum half is a second classical one: every signature in it is good.
        k = cluster_keys()
        k['root-ml.key'], k['sign-ml.key'] = cluster.ED + os.urandom(32), cluster.ED + os.urandom(32)
        try:
            m = cluster.tool('init', {**k, 'name': 'test-home', 'id': 'ab' * 16, 'generation': 1, 'root-days': 30, 'signing-days': 10})
        except cluster.Stop:
            return  # the tool would not even make it
        certs = {c: m[c + '.crt'] for c in cluster.CERTS}
        d = {'v': 1, 'name': 'test-home', 'id': 'ab' * 16, 'generation': 1, 'made': 1, 'fingerprint': cluster.fingerprint(m['root-ed.hash'].decode().strip(), m['root-ml.hash'].decode().strip()),
             'certificates': {c: certs[c].decode() for c in cluster.CERTS}}
        statement = json.dumps(d, sort_keys=True, separators=(',', ':'))
        with self.assertRaises(cluster.Stop) as e:
            s = cluster.tool('sign', {'sign-ed.key': k['sign-ed.key'], 'sign-ml.key': k['sign-ml.key'], 'sign-ed.crt': certs['sign-ed'], 'sign-ml.crt': certs['sign-ml'], 'text': cluster.SAYS + statement.encode()})
            cluster.looked(certs, statement, {'ed25519': s['sig-ed'], 'mldsa65': s['sig-ml']})
        self.assertNotIn('cannot be built', str(e.exception))

    def test_generation_is_in_the_certificate(self):
        d = json.loads(self.statement)
        d['generation'] = 2
        statement = json.dumps(d, sort_keys=True, separators=(',', ':'))
        s = cluster.tool('sign', {**self.sk, 'text': cluster.SAYS + statement.encode()})
        self.bad(statement=statement, sig={'ed25519': s['sig-ed'], 'mldsa65': s['sig-ml']})

    def test_tool_takes_no_other_work_and_no_strange_file(self):
        with self.assertRaises(cluster.Stop):
            cluster.tool('run', {})
        with self.assertRaises(cluster.Stop):
            cluster.tool('sign', {**self.sk, 'sign-ed.key': self.keys['root-ed.key'], 'text': b'x'})  # a key that is not the certificate's


if __name__ == '__main__':
    unittest.main()
