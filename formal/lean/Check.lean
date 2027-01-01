import Caronte.Budget
import Caronte.Admission

/-! `lake env lean Check.lean` stampa gli assiomi usati: sono ammessi solo quelli del nucleo di Lean. -/
#print axioms Caronte.inv_from_empty
#print axioms Caronte.admit_bound
#print axioms Caronte.suspended_denies
#print axioms Caronte.retry_idem
#print axioms Caronte.settle_within
#print axioms Caronte.unknown_holds
#print axioms Caronte.cancel_needs_proof

#print axioms Caronte.Admission.admitted_matches
#print axioms Caronte.Admission.historical_denial
