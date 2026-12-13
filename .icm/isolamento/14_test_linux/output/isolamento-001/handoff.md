# Handoff 14_test_linux

File modificato: tests/isolated-delivery.test.cjs

- prepare({ mutate, allowedWrite = ['a.txt','sub/'] }) passa allowedWrite a freezeCandidate.
- "V16 solo cambio di modo registrato" usa allowedWrite ['b.txt'].
- Nuovo test "V16 cambio di modo fuori perimetro rifiutato" (skip su win32): chmod b.txt con allowedWrite di default => /fuori perimetro/.

Verifica su Windows: node --test tests/isolated-delivery.test.cjs -> 37 test, 33 pass, 0 fail, 4 skipped (test di modo). Non verificato su Linux.
