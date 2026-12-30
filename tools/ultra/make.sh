#!/bin/bash
# The people of Ultra, from nothing to public/assets/ultra.
#   npm install                       once
#   ./make.sh mary joseph             these two (default: everyone)
#   ./make.sh -k mary                 keep the clothes draped last time: quick, for changes of face, hair or skin
#   ./make.sh -p                      the pictures everybody shares: skin detail, hair, lashes, teeth, feathers
# BETLEJEM_SRC: folder with the MakeHuman and Poly Haven sources.  BETLEJEM_SKINS: folder with MakeHuman's packs, skins01 as
# s1/a.zip and skins02 as s2/a.zip.  BLENDER: the program, if it is not called blender.  OUT: another place for the result.
set -e
cd "$(dirname "$0")"
: "${BETLEJEM_SRC:?is not set}"
WORK=${WORK:-$PWD/work}; OUT=${OUT:-$PWD/../../public/assets/ultra}; M=$BETLEJEM_SRC/mhsys
mkdir -p "$WORK"/{cloth,models,pictures} "$OUT"/{chars,skin}
if [[ $1 == -p ]]; then
  python3 skins.py "$WORK/pictures" young mid old; python3 locks.py "$WORK/pictures/locks.png"; python3 feathers.py "$WORK/pictures/feathers.png"
  cp "$M/teeth/teeth_base/teeth.png" "$WORK/pictures/teeth.png"; cp "$M/eyelashes/eyelashes01/eyelashes01.png" "$WORK/pictures/lash.png"
  python3 pictures.py "$WORK/pictures" "$OUT/skin" young mid old locks feathers teeth lash; exit
fi
if [[ $1 == -k ]]; then KEEP=1; shift; fi
NAMES=("$@"); [[ $# -gt 0 ]] || NAMES=(mary joseph melchior caspar balthazar angel_open angel_pray shepherd elder boy watchman innkeeper woman grandmother baby)
for n in "${NAMES[@]}"; do
  if [[ -z $KEEP || ! -f "$WORK/cloth/$n.npz" ]]; then
    HD=1 "${BLENDER:-blender}" -b --factory-startup -P ../build_char.py -- "$n" "$WORK/cloth" > "$WORK/cloth/$n.log" 2>&1 || { tail -5 "$WORK/cloth/$n.log"; exit 1; }
    [[ -f "$WORK/cloth/$n.npz" ]] || { tail -5 "$WORK/cloth/$n.log"; exit 1; }
  fi
  python3 people.py "$WORK/cloth" "$WORK/models" "$n"
done
python3 skins.py "$WORK/pictures" "${NAMES[@]}"; python3 pictures.py "$WORK/pictures" "$OUT/skin" "${NAMES[@]}"
node pack.mjs "$WORK/models" "$OUT/chars" "${NAMES[@]}"
