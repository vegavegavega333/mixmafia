#!/bin/sh
# il browser di prova, dentro la rete della casa $CASA (vedi reti.py)
exec ip netns exec "mmp$CASA" "${CHROME:-/opt/pw-browsers/chromium}" "$@"
