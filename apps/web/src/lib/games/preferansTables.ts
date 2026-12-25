// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Made by tools/preferans-fit.mts, do not edit. What the holding in one suit is worth in tricks (see there):
// one letter for each of the 256 holdings, (code - 35) / 10 - 0.7.
const read = (s: string) => Float32Array.from(s, (x) => (x.charCodeAt(0) - 35) / 10 - 0.7);
export const TRUMP = read("-#')#)--,+),)+29+)'4+32;+//;-;:I,)-4*.3>#87>2@>J,21?2@?K2@@JAKLW#2/2/44B)65D5BCN/89F8FFQ9FFPFPPX8:;H=IIR;JITISS\\=JJTJSSZJTSZT[[c88:A7:?I4==K<JKU3AAKCLMV@LLVNWV`7BBPBOOYCOPYOXXaDPPYPYYaPZYbZaakCHFTFUT\\FUS]T]^cIUV]U]]dV\\^c^edjJVW^V__eW]_f]dekV^^e_ddk_ecjdjjr");
export const SIDE = read("/,,)-((&-)(&+&&(-**&(&&(+&&)%))4,*+&*&&)'&')&()()'','+*-(+*;*0%..++(*))++()**,++,*++,-+6,..-,0?200/3042=132#59;6352444@63786;666734232244126256:31252554366364:-6447588?5:7888<8699K:88896+8=8/8=;;@;>>B;>?4><N<<??CA=.<?>FR@<<<?AABB@@@A?@@?@@@@4C-@KV@J@@@4@@@");
export const NT = read("###'#&&*#%&+&)(+#$%&%'(,&()+'++5#'&)&*),&))-*,-2%++/+--.-20.+-13$-+.,-..+.-2--./-2-0.23/.40206380113242<1794363P2433789737<;869=579667687678899;797=9;79998<9<<E:99<:<>?<<;D;K;H;==B=JJ`AD>rRF@h?@@E@CDS@DDSDIKQBDDJBKKJFUIIELSXEJH=ESLRGIJLZSf^JOOHNRfBIfe\\E_O{");
export const MIS = read("302,9,9)=.8*<*E'?09*@)?(I/4'K'C#?47+C*@'H0F&I%=&H0@&K&3#N*F&K$J1>5:-E-?%K/D$K%=#I2;&Q%?#M+B$D%=*J5A(N)N#K-<%K'A,P/<#J$<#S&H#I+=#@38-?.;$F/A$H$;#C3K#E$:#N+A#O#3#F7=%J&6#J-B#S#:0P/B#D#@#B#9#C#43M9?(G(C#I-B#B#6#Q<B#B$E#E&?#9#:AI1B#E#;+B'8#D#D0B,;#J#D5P#G6E<KF");
