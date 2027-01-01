import Lake
open Lake DSL

package caronte

@[default_target]
lean_lib Caronte where
  roots := #[`Caronte.Budget, `Caronte.Vectors, `Caronte.PureCore, `Caronte.Admission, `Caronte.AdmissionVectors]

/-- Stampa i vettori che `tests/budget-lean.test.cjs` ripete su `budget.cjs`. -/
lean_exe vettori where
  root := `Main

lean_exe admissionVectors where
  root := `AdmissionMain
