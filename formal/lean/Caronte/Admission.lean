import Lean

/-! Modello puro: i valori rappresentano identità già validate; non modella
    filesystem, attestazioni, host, concorrenza o l'attivazione runtime. -/
namespace Caronte.Admission

structure Input where
  revision : Nat
  solutionRevision : Nat
  profile : Nat
  solutionProfile : Nat
  member : Bool
  resource : Bool

def admit (i : Input) : Bool :=
  decide (i.revision = i.solutionRevision ∧ i.profile = i.solutionProfile ∧
    i.member = true ∧ i.resource = true)

theorem admitted_matches (i : Input) (h : admit i = true) :
    i.revision = i.solutionRevision ∧ i.profile = i.solutionProfile := by
  have facts : i.revision = i.solutionRevision ∧ i.profile = i.solutionProfile ∧
      i.member = true ∧ i.resource = true := of_decide_eq_true h
  exact ⟨facts.1, facts.2.1⟩

inductive Mode where
  | off | observe | enforce | other

def compose (historical formal : Bool) (mode : Mode) : Bool :=
  match mode with
  | .off | .observe => historical
  | .enforce | .other => historical && formal

theorem historical_denial (formal : Bool) (mode : Mode) :
    compose false formal mode = false := by
  cases mode <;> rfl

end Caronte.Admission
