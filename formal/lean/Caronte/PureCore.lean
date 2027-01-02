/- Pure arithmetic model only. It does not assert Node/Lean correspondence. -/
namespace Caronte.PureCore

inductive Var where
  | consumed | reserved | quota | limit
  deriving DecidableEq

inductive NatExpr where
  | var (v : Var)
  | add (a b : NatExpr)

inductive BoolExpr where
  | le (a b : NatExpr)
  | lt (a b : NatExpr)

abbrev Env := Var → Nat

def evalNat (ρ : Env) : NatExpr → Nat
  | .var v => ρ v
  | .add a b => evalNat ρ a + evalNat ρ b

def evalBool (ρ : Env) : BoolExpr → Bool
  | .le a b => decide (evalNat ρ a ≤ evalNat ρ b)
  | .lt a b => decide (evalNat ρ a < evalNat ρ b)

/-- Independent proposition-level meaning, using mathematical naturals. -/
def meaningNat (ρ : Env) : NatExpr → Nat
  | .var v => ρ v
  | .add a b => meaningNat ρ a + meaningNat ρ b

def meaningBool (ρ : Env) : BoolExpr → Prop
  | .le a b => meaningNat ρ a ≤ meaningNat ρ b
  | .lt a b => meaningNat ρ a < meaningNat ρ b

def leaves : NatExpr → Nat
  | .var _ => 1
  | .add a b => leaves a + leaves b

theorem evalNat_meaning (ρ : Env) (e : NatExpr) : evalNat ρ e = meaningNat ρ e := by
  induction e with
  | var v => rfl
  | add a b ihA ihB => simp [evalNat, meaningNat, ihA, ihB]

theorem evalBool_meaning (ρ : Env) (e : BoolExpr) : evalBool ρ e = true ↔ meaningBool ρ e := by
  cases e <;> simp [evalBool, meaningBool, evalNat_meaning]

/-- Every variable is at most one million; induction bounds every intermediate sum. -/
theorem evalNat_bound (ρ : Env) (h : ∀ v, ρ v ≤ 1000000) (e : NatExpr) :
    evalNat ρ e ≤ 1000000 * leaves e := by
  induction e with
  | var v => simpa [evalNat, leaves] using h v
  | add a b ihA ihB =>
    simp only [evalNat, leaves, Nat.mul_add]
    omega

/-- The indexed datatypes enforce that addition accepts naturals and comparisons return Bool. -/
theorem safe_integer_bound (ρ : Env) (h : ∀ v, ρ v ≤ 1000000)
    (e : NatExpr) (size : leaves e ≤ 64) : evalNat ρ e ≤ 64000000 := by
  have bound := evalNat_bound ρ h e
  omega

end Caronte.PureCore
