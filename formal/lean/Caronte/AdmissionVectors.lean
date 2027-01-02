import Caronte.Admission

namespace Caronte.Admission

/-- Vettori finiti: ciascuna condizione varia, incluse più cause di diniego. -/
def cases : List Input := [
  ⟨1, 1, 2, 2, true, true⟩,
  ⟨0, 1, 2, 2, true, true⟩,
  ⟨1, 1, 3, 2, true, true⟩,
  ⟨1, 1, 2, 2, false, true⟩,
  ⟨1, 1, 2, 2, true, false⟩,
  ⟨0, 1, 3, 2, false, false⟩,
  ⟨0, 0, 0, 0, true, true⟩]

def inputJson (i : Input) : String :=
  s!"[{i.revision},{i.solutionRevision},{i.profile},{i.solutionProfile},{i.member},{i.resource},{admit i}]"

def bools : List Bool := [false, true]
def modes : List (String × Mode) := [("off", .off), ("observe", .observe), ("enforce", .enforce), ("other", .other)]
def compositionJson (h f : Bool) (m : String × Mode) : String :=
  s!"[{h},{f},\"{m.1}\",{compose h f m.2}]"

def vectorsJson : String :=
  let compositions := bools.flatMap fun h => bools.flatMap fun f => modes.map (compositionJson h f)
  "{\"admission\":[" ++ ",".intercalate (cases.map inputJson) ++
    "],\"composition\":[" ++ ",".intercalate compositions ++ "]}"

end Caronte.Admission
