import Caronte.Budget

/-
Vettori condivisi con il codice: sequenze pseudocasuali fisse e, per ogni passo, il risultato del modello provato.
`compact` e `lower` non compaiono: nel codice vivono nella scrittura su disco, coperta da `tests/budget.test.cjs`.
-/
namespace Caronte

/-- Generatore lineare: sempre la stessa sequenza, su ogni macchina. -/
def next (seed : Nat) : Nat := (seed * 1103515245 + 12345) % 2147483648

def pick (seed n : Nat) : Nat := (seed / 65536) % n

def opOf (seed : Nat) : Op :=
  let a := next seed
  let b := next a
  let c := next b
  let id := pick a 4
  let amount := pick b 61
  let flag := pick c 3 = 0
  match pick seed 12 with
  | 0 | 1 | 2 => .reserve id amount (!flag)
  | 3 | 4 => .settle id amount flag
  | 5 => .markUnknown id
  | 6 | 7 => .cancel id (!flag)
  | 8 | 9 => .charge id amount flag
  | _ => .attach id (pick c 4)

def Outcome.text : Outcome → String
  | .accepted => "accepted" | .wouldDeny => "would-deny" | .denied => "denied" | .suspended => "suspended"
  | .idempotent => "idempotent" | .conflict => "conflict" | .settled => "settled" | .overrun => "overrun"
  | .unknown => "unknown" | .cancelled => "cancelled" | .attached => "attached"

def Op.json : Op → String
  | .reserve id q e => s!"[\"reserve\",{id},{q},{e}]"
  | .settle id t e => s!"[\"settle\",{id},{t},{e}]"
  | .markUnknown id => s!"[\"markUnknown\",{id}]"
  | .cancel id p => s!"[\"cancel\",{id},{p}]"
  | .charge w t e => s!"[\"charge\",{w},{t},{e}]"
  | .attach id w => s!"[\"attach\",{id},{w}]"
  | .compact _ => "[\"compact\"]"
  | .lower n => s!"[\"lower\",{n}]"

/-- Un worker già passato alla sua prenotazione non viene addebitato di nuovo: nel codice lo ferma il registro dei messaggi. -/
def repeated (adopted : List Nat) : Op → Bool
  | .charge w _ _ => adopted.contains w
  | _ => false

def adoption : Op → Outcome → List Nat
  | .attach _ w, .settled | .attach _ w, .overrun => [w]
  | _, _ => []

def trace : Nat → Nat → List Nat → Ledger → List String
  | 0, _, _, _ => []
  | n + 1, seed, adopted, l =>
    let op := opOf seed
    let rest := next (next (next (next seed)))
    if repeated adopted op then trace n rest adopted l
    else
      let (l', outcome) := step l op
      s!"[{op.json},\"{outcome.text}\",{l'.consumed},{l'.reserved},{l'.suspended.isSome}]" :: trace n rest (adoption op outcome ++ adopted) l'

def traceJson (seed : Nat) : String :=
  let limit := 60 + 20 * (seed % 5)
  s!"\{\"limit\":{limit},\"steps\":[{",".intercalate (trace 16 (next (seed * 7919 + 1)) [] { limit })}]}"

def vectorsJson : String := "[\n" ++ ",\n".intercalate ((List.range 120).map traceJson) ++ "\n]"

end Caronte
