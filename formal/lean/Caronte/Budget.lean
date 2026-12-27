/-
Modello del registro del budget (`.claude/routing/formal/budget.cjs`) e prova che nessuna sequenza di transizioni
rompe gli invarianti di `audit`. Solo il nucleo di Lean: nessuna libreria esterna, nessun assioma aggiunto.

Fuori dal modello: messaggi doppi tra prenotazioni, file su disco e lock, tempo, interi oltre 2^53.
-/
namespace Caronte

inductive Id where
  | req (n : Nat)
  | free (n : Nat)
  deriving DecidableEq, Repr

inductive Phase where
  | held | unknown | settled | cancelled
  deriving DecidableEq, Repr

/-- `asked` è la quota chiesta: distingue una richiesta ripetuta da una diversa. `quota` è quella concessa. -/
structure Rec where
  asked : Nat := 0
  quota : Nat
  used : Nat := 0
  phase : Phase := .held
  estimated : Bool := false
  bound : Bool := false
  deriving DecidableEq, Repr

/-- Perché le ammissioni sono sospese: una prenotazione oltre la quota oppure il totale oltre il limite. -/
inductive Cause where
  | record (id : Id)
  | limit
  deriving DecidableEq, Repr

structure Ledger where
  limit : Nat
  consumed : Nat := 0
  reserved : Nat := 0
  suspended : Option Cause := none
  recs : List (Id × Rec) := []
  compacted : Nat := 0
  deriving Repr

inductive Outcome where
  | accepted | wouldDeny | denied | suspended | idempotent | conflict | settled | overrun | unknown | cancelled | attached
  deriving DecidableEq, Repr

/-! ### Mappa delle prenotazioni -/

def lookup (id : Id) : List (Id × Rec) → Option Rec
  | [] => none
  | (i, r) :: l => if i = id then some r else lookup id l

def put (id : Id) (new : Rec) : List (Id × Rec) → List (Id × Rec)
  | [] => []
  | (i, r) :: l => if i = id then (i, new) :: l else (i, r) :: put id new l

def del (id : Id) : List (Id × Rec) → List (Id × Rec)
  | [] => []
  | (i, r) :: l => if i = id then l else (i, r) :: del id l

def sum (f : Rec → Nat) : List (Id × Rec) → Nat
  | [] => 0
  | (_, r) :: l => f r + sum f l

/-- Quota ancora impegnata: solo le prenotazioni aperte o incerte. -/
def openQuota (r : Rec) : Nat :=
  match r.phase with
  | .held | .unknown => r.quota
  | .settled | .cancelled => 0

/-- Consumo registrato: solo le prenotazioni chiuse con consumo osservato. -/
def usedOf (r : Rec) : Nat :=
  match r.phase with
  | .settled => r.used
  | .held | .unknown | .cancelled => 0

def Rec.isOpen (r : Rec) : Bool := r.phase = .held || r.phase = .unknown

/-! ### Transizioni -/

inductive Op where
  | reserve (id quota : Nat) (enforce : Bool)
  | settle (id tokens : Nat) (estimated : Bool)
  | markUnknown (id : Nat)
  | cancel (id : Nat) (proven : Bool)
  | charge (worker tokens : Nat) (estimated : Bool)
  | attach (id worker : Nat)
  | compact (id : Id)
  | lower (limit : Nat)
  deriving Repr

def over (l : Ledger) (c r : Nat) : Bool := decide (l.limit < c + r)

/-- La prima causa resta: una seconda non la sostituisce. -/
def first (old : Option Cause) (now : Bool) (cause : Cause) : Option Cause :=
  match old with
  | some c => some c
  | none => if now then some cause else none

def reserve (l : Ledger) (id quota : Nat) (enforce : Bool) : Ledger × Outcome :=
  match lookup (.req id) l.recs with
  | some r => (l, if r.asked = quota then .idempotent else .conflict)
  | none =>
    let blocked := l.suspended.isSome || over l (l.consumed + l.reserved) quota
    if blocked && enforce then (l, if l.suspended.isSome then .suspended else .denied)
    else
      let held := if blocked then 0 else quota
      ({ l with reserved := l.reserved + held, recs := (.req id, { asked := quota, quota := held }) :: l.recs },
        if blocked then .wouldDeny else .accepted)

/-- Consumo da registrare: una stima vale almeno la quota. -/
def charged (r : Rec) (tokens : Nat) (estimated : Bool) : Nat := if estimated then max tokens r.quota else tokens

def settle (l : Ledger) (id tokens : Nat) (estimated : Bool) : Ledger × Outcome :=
  match lookup (.req id) l.recs with
  | none => (l, .denied)
  | some r =>
    let used := charged r tokens estimated
    if r.phase = .cancelled then (l, .denied)
    else if r.phase = .settled then (l, if r.used = used then .idempotent else .conflict)
    else
      let exceeded := decide (r.quota < used)
      ({ l with consumed := l.consumed + used, reserved := l.reserved - r.quota, suspended := first l.suspended exceeded (.record (.req id)),
                recs := put (.req id) { r with used, phase := .settled, estimated } l.recs },
        if exceeded then .overrun else .settled)

def markUnknown (l : Ledger) (id : Nat) : Ledger × Outcome :=
  match lookup (.req id) l.recs with
  | none => (l, .idempotent)
  | some r =>
    if r.phase = .held then ({ l with recs := put (.req id) { r with phase := .unknown } l.recs }, .unknown)
    else (l, .idempotent)

def cancel (l : Ledger) (id : Nat) (proven : Bool) : Ledger × Outcome :=
  match lookup (.req id) l.recs with
  | none => (l, .denied)
  | some r =>
    if r.phase = .cancelled then (l, .idempotent)
    else if proven && r.isOpen then
      ({ l with reserved := l.reserved - r.quota, recs := put (.req id) { r with phase := .cancelled } l.recs }, .cancelled)
    else (l, .denied)

/-- Consumo di un worker senza prenotazione: quota zero, addebitato per intero. -/
def charge (l : Ledger) (worker tokens : Nat) (estimated : Bool) : Ledger × Outcome :=
  match lookup (.free worker) l.recs with
  | some _ => (l, .idempotent)
  | none =>
    let exceeded := decide (0 < tokens) && over l (l.consumed + tokens) l.reserved
    ({ l with consumed := l.consumed + tokens, suspended := first l.suspended exceeded (.record (.free worker)),
              recs := (.free worker, { quota := 0, used := tokens, phase := .settled, estimated, bound := true }) :: l.recs },
      if exceeded then .overrun else .settled)

/-- Il consumo già addebitato senza prenotazione passa alla prenotazione del worker. -/
def adopt (l : Ledger) (id worker : Nat) (r free : Rec) : Ledger × Outcome :=
  let used := charged r free.used free.estimated
  let consumed := l.consumed - free.used + used
  let reserved := l.reserved - r.quota
  let kept := if l.suspended = some (.record (.free worker)) then none else l.suspended
  let own := first kept (decide (r.quota < used)) (.record (.req id))
  ({ l with consumed, reserved, suspended := first own (over l consumed reserved) .limit,
            recs := del (.free worker) (put (.req id) { r with used, phase := .settled, estimated := free.estimated, bound := true } l.recs) },
    if r.quota < used then .overrun else .settled)

def attach (l : Ledger) (id worker : Nat) : Ledger × Outcome :=
  match lookup (.req id) l.recs with
  | none => (l, .idempotent)
  | some r =>
    if !r.isOpen || r.bound then (l, .idempotent)
    else match lookup (.free worker) l.recs with
      | none => ({ l with recs := put (.req id) { r with bound := true } l.recs }, .attached)
      | some free => if free.phase = .settled then adopt l id worker r free else (l, .idempotent)

/-- Un record chiuso confluisce nel totale. -/
def compact (l : Ledger) (id : Id) : Ledger × Outcome :=
  match lookup id l.recs with
  | none => (l, .idempotent)
  | some r =>
    if r.isOpen then (l, .idempotent)
    else ({ l with recs := del id l.recs, compacted := l.compacted + usedOf r }, .idempotent)

def lower (l : Ledger) (limit : Nat) : Ledger × Outcome :=
  let limit := min l.limit limit
  ({ l with limit, suspended := first l.suspended (decide (limit < l.consumed + l.reserved)) .limit }, .idempotent)

def step (l : Ledger) : Op → Ledger × Outcome
  | .reserve id q e => reserve l id q e
  | .settle id t e => settle l id t e
  | .markUnknown id => markUnknown l id
  | .cancel id p => cancel l id p
  | .charge w t e => charge l w t e
  | .attach id w => attach l id w
  | .compact id => compact l id
  | .lower n => lower l n

def run (l : Ledger) (ops : List Op) : Ledger := ops.foldl (fun l op => (step l op).1) l

/-! ### Invarianti: gli stessi controlli di `audit` -/

structure Inv (l : Ledger) : Prop where
  consumed : l.consumed = l.compacted + sum usedOf l.recs
  reserved : l.reserved = sum openQuota l.recs
  within : l.suspended ≠ none ∨ l.consumed + l.reserved ≤ l.limit

theorem inv_empty (limit : Nat) : Inv { limit } := ⟨rfl, rfl, Or.inr (Nat.zero_le _)⟩

/-! ### Somme sulla mappa -/

theorem sum_put {f : Rec → Nat} {id : Id} {r new : Rec} :
    ∀ {l : List (Id × Rec)}, lookup id l = some r → sum f (put id new l) + f r = sum f l + f new
  | [], h => by simp [lookup] at h
  | (i, x) :: l, h => by
    by_cases hi : i = id
    · simp [lookup, hi] at h
      subst h
      simp [put, hi, sum]
      omega
    · simp [lookup, hi] at h
      have := sum_put (f := f) (new := new) h
      simp [put, hi, sum]
      omega

theorem sum_del {f : Rec → Nat} {id : Id} {r : Rec} :
    ∀ {l : List (Id × Rec)}, lookup id l = some r → sum f (del id l) + f r = sum f l
  | [], h => by simp [lookup] at h
  | (i, x) :: l, h => by
    by_cases hi : i = id
    · simp [lookup, hi] at h
      subst h
      simp [del, hi, sum]
      omega
    · simp [lookup, hi] at h
      have := sum_del (f := f) h
      simp [del, hi, sum]
      omega

theorem lookup_put_ne {id other : Id} {new : Rec} (h : id ≠ other) :
    ∀ l : List (Id × Rec), lookup other (put id new l) = lookup other l
  | [] => rfl
  | (i, x) :: l => by
    by_cases hi : i = id
    · have : i ≠ other := fun e => h (hi ▸ e)
      simp [put, hi, lookup, h]
    · by_cases ho : i = other
      · simp [put, lookup, ho, Ne.symm h]
      · simp [put, hi, lookup, ho, lookup_put_ne h l]

theorem first_none {old : Option Cause} {now : Bool} {c : Cause} : first old now c = none ↔ old = none ∧ now = false := by
  cases old <;> cases now <;> simp [first]

theorem openQuota_of_open {r : Rec} (h : r.isOpen = true) : openQuota r = r.quota ∧ usedOf r = 0 := by
  cases hp : r.phase <;> simp [Rec.isOpen, openQuota, usedOf, hp] at *

theorem openQuota_of_closed {r : Rec} (h : r.isOpen = false) : openQuota r = 0 := by
  cases hp : r.phase <;> simp [Rec.isOpen, openQuota, hp] at *

/-! ### Ogni transizione conserva gli invarianti -/

theorem inv_reserve {l : Ledger} (h : Inv l) (id q : Nat) (e : Bool) : Inv (reserve l id q e).1 := by
  obtain ⟨hc, hr, hw⟩ := h
  unfold reserve
  split
  · exact ⟨hc, hr, hw⟩
  · dsimp only
    split
    · exact ⟨hc, hr, hw⟩
    · refine ⟨?_, ?_, ?_⟩
      · simp [sum, usedOf, hc]
      · simp [sum, openQuota, hr]; omega
      · cases hs : l.suspended
        · right
          simp [hs, over] at hw ⊢
          split <;> omega
        · left; simp

theorem inv_settle {l : Ledger} (h : Inv l) (id t : Nat) (e : Bool) : Inv (settle l id t e).1 := by
  obtain ⟨hc, hr, hw⟩ := h
  unfold settle
  split
  · exact ⟨hc, hr, hw⟩
  · rename_i r hl
    dsimp only
    split
    · exact ⟨hc, hr, hw⟩
    · split
      · exact ⟨hc, hr, hw⟩
      · rename_i h1 h2
        have hopen : r.isOpen = true := by cases hp : r.phase <;> simp_all [Rec.isOpen]
        obtain ⟨hq, hu⟩ := openQuota_of_open hopen
        have su := sum_put (f := usedOf) (new := { r with used := charged r t e, phase := .settled, estimated := e }) hl
        have so := sum_put (f := openQuota) (new := { r with used := charged r t e, phase := .settled, estimated := e }) hl
        simp only [usedOf, openQuota] at su so hq hu
        refine ⟨?_, ?_, ?_⟩
        · simp only; omega
        · simp only; omega
        · cases hs : l.suspended
          · by_cases hx : r.quota < charged r t e
            · left; simp [first, hx]
            · right
              simp [hs] at hw
              simp only
              omega
          · left; simp [first]

theorem inv_markUnknown {l : Ledger} (h : Inv l) (id : Nat) : Inv (markUnknown l id).1 := by
  obtain ⟨hc, hr, hw⟩ := h
  unfold markUnknown
  split
  · exact ⟨hc, hr, hw⟩
  · rename_i r hl
    split
    · rename_i hp
      have su := sum_put (f := usedOf) (new := { r with phase := .unknown }) hl
      have so := sum_put (f := openQuota) (new := { r with phase := .unknown }) hl
      simp only [usedOf, openQuota, hp] at su so
      exact ⟨by simp only; omega, by simp only; omega, hw⟩
    · exact ⟨hc, hr, hw⟩

theorem inv_cancel {l : Ledger} (h : Inv l) (id : Nat) (p : Bool) : Inv (cancel l id p).1 := by
  obtain ⟨hc, hr, hw⟩ := h
  unfold cancel
  split
  · exact ⟨hc, hr, hw⟩
  · rename_i r hl
    split
    · exact ⟨hc, hr, hw⟩
    · split
      · rename_i hp
        simp only [Bool.and_eq_true] at hp
        obtain ⟨hq, hu⟩ := openQuota_of_open hp.2
        have su := sum_put (f := usedOf) (new := { r with phase := .cancelled }) hl
        have so := sum_put (f := openQuota) (new := { r with phase := .cancelled }) hl
        simp only [usedOf, openQuota] at su so hq hu
        refine ⟨by simp only; omega, by simp only; omega, ?_⟩
        cases hw with
        | inl hs => exact Or.inl hs
        | inr hw => right; simp only; omega
      · exact ⟨hc, hr, hw⟩

theorem inv_charge {l : Ledger} (h : Inv l) (w t : Nat) (e : Bool) : Inv (charge l w t e).1 := by
  obtain ⟨hc, hr, hw⟩ := h
  unfold charge
  split
  · exact ⟨hc, hr, hw⟩
  · refine ⟨?_, ?_, ?_⟩
    · simp [sum, usedOf, hc]; omega
    · simp [sum, openQuota, hr]
    · cases hs : l.suspended
      · simp [hs] at hw
        by_cases hx : l.limit < l.consumed + t + l.reserved
        · left
          have : 0 < t := by omega
          simp [first, over, hx, this]
        · right; simp only; omega
      · left; simp [first]

theorem inv_adopt {l : Ledger} (h : Inv l) {id w : Nat} {r free : Rec} (hl : lookup (.req id) l.recs = some r)
    (hf : lookup (.free w) l.recs = some free) (hopen : r.isOpen = true) (hs : free.phase = .settled) :
    Inv (adopt l id w r free).1 := by
  obtain ⟨hc, hr, _⟩ := h
  obtain ⟨hq, hu⟩ := openQuota_of_open hopen
  let new : Rec := { r with used := charged r free.used free.estimated, phase := .settled, estimated := free.estimated, bound := true }
  have su := sum_put (f := usedOf) (new := new) hl
  have so := sum_put (f := openQuota) (new := new) hl
  have hf' : lookup (.free w) (put (.req id) new l.recs) = some free := by rw [lookup_put_ne (by simp)]; exact hf
  have du := sum_del (f := usedOf) hf'
  have dn := sum_del (f := openQuota) hf'
  have fu := sum_del (f := usedOf) hf
  have hn1 : usedOf new = charged r free.used free.estimated := rfl
  have hn2 : openQuota new = 0 := rfl
  have hf1 : usedOf free = free.used := by simp [usedOf, hs]
  have hf2 : openQuota free = 0 := by simp [openQuota, hs]
  refine ⟨?_, ?_, ?_⟩
  · show l.consumed - free.used + charged r free.used free.estimated = l.compacted + sum usedOf (del (.free w) (put (.req id) new l.recs))
    omega
  · show l.reserved - r.quota = sum openQuota (del (.free w) (put (.req id) new l.recs))
    omega
  · by_cases hx : l.limit < l.consumed - free.used + charged r free.used free.estimated + (l.reserved - r.quota)
    · left; simp [adopt, first_none, over, hx]
    · right; simp only [adopt]; omega

theorem inv_attach {l : Ledger} (h : Inv l) (id w : Nat) : Inv (attach l id w).1 := by
  unfold attach
  split
  · exact h
  · rename_i r hl
    split
    · exact h
    · rename_i hb
      split
      · obtain ⟨hc, hr, hw⟩ := h
        have su := sum_put (f := usedOf) (new := { r with bound := true }) hl
        have so := sum_put (f := openQuota) (new := { r with bound := true }) hl
        simp only [usedOf, openQuota] at su so
        exact ⟨by simp only; omega, by simp only; omega, hw⟩
      · rename_i free hf
        split
        · rename_i hs
          exact inv_adopt h hl hf (by simp at hb; exact hb.1) hs
        · exact h

theorem inv_compact {l : Ledger} (h : Inv l) (id : Id) : Inv (compact l id).1 := by
  unfold compact
  split
  · exact h
  · rename_i r hl
    split
    · exact h
    · rename_i hb
      obtain ⟨hc, hr, hw⟩ := h
      have du := sum_del (f := usedOf) hl
      have dn := sum_del (f := openQuota) hl
      have hq := openQuota_of_closed (r := r) (by simpa using hb)
      exact ⟨by simp only; omega, by simp only; omega, hw⟩

theorem inv_lower {l : Ledger} (h : Inv l) (n : Nat) : Inv (lower l n).1 := by
  obtain ⟨hc, hr, _⟩ := h
  refine ⟨hc, hr, ?_⟩
  by_cases hx : min l.limit n < l.consumed + l.reserved
  · left; simp only [lower, ne_eq, first_none, hx]; simp
  · right; simp only [lower]; omega

theorem inv_step {l : Ledger} (h : Inv l) (op : Op) : Inv (step l op).1 := by
  cases op with
  | reserve id q e => exact inv_reserve h id q e
  | settle id t e => exact inv_settle h id t e
  | markUnknown id => exact inv_markUnknown h id
  | cancel id p => exact inv_cancel h id p
  | charge w t e => exact inv_charge h w t e
  | attach id w => exact inv_attach h id w
  | compact id => exact inv_compact h id
  | lower n => exact inv_lower h n

/-- Teorema principale: qualunque sequenza, di qualunque lunghezza, conserva gli invarianti. -/
theorem inv_run : ∀ (ops : List Op) {l : Ledger}, Inv l → Inv (run l ops)
  | [], _, h => h
  | op :: ops, _, h => inv_run ops (inv_step h op)

theorem inv_from_empty (limit : Nat) (ops : List Op) : Inv (run { limit } ops) := inv_run ops (inv_empty limit)

/-! ### Conseguenze per chi delega -/

/-- Una delega ammessa sta sempre dentro il limite. -/
theorem admit_bound {l : Ledger} {id q : Nat} {e : Bool} (h : (reserve l id q e).2 = .accepted) :
    (reserve l id q e).1.consumed + (reserve l id q e).1.reserved ≤ l.limit := by
  unfold reserve at h ⊢
  split at h
  · split at h <;> simp at h
  · dsimp only at h ⊢
    cases hb : (l.suspended.isSome || over l (l.consumed + l.reserved) q)
    · simp [over] at hb ⊢; omega
    · cases e <;> simp [hb] at h
      split at h <;> simp at h

/-- Con le ammissioni sospese nessuna nuova delega passa. -/
theorem suspended_denies {l : Ledger} {id q : Nat} (hs : l.suspended ≠ none) : (reserve l id q true).2 ≠ .accepted := by
  unfold reserve
  split
  · split <;> simp
  · have : l.suspended.isSome = true := by cases h : l.suspended <;> simp_all
    simp [this]

/-- La stessa richiesta ripetuta non cambia il registro. -/
theorem retry_idem {l : Ledger} {id q q' : Nat} {e e' : Bool} (h : (reserve l id q e).2 = .accepted) :
    (reserve (reserve l id q e).1 id q' e').1 = (reserve l id q e).1 := by
  unfold reserve at h ⊢
  split at h
  · split at h <;> simp at h
  · dsimp only at h ⊢
    split at h
    · split at h <;> simp at h
    · rename_i hb
      simp [hb, lookup]

/-- Un consumo dentro la quota non sospende e resta nel limite. -/
theorem settle_within {l : Ledger} (h : Inv l) {id t : Nat} {e : Bool} (hs : l.suspended = none)
    (ho : (settle l id t e).2 = .settled) :
    (settle l id t e).1.suspended = none ∧ (settle l id t e).1.consumed + (settle l id t e).1.reserved ≤ l.limit := by
  have hi := inv_settle h id t e
  have hlim : (settle l id t e).1.limit = l.limit := by
    unfold settle; split
    · rfl
    · dsimp only; split
      · rfl
      · split <;> rfl
  have hsus : (settle l id t e).1.suspended = none := by
    unfold settle at ho ⊢
    split at ho
    · simp at ho
    · dsimp only at ho ⊢
      split at ho
      · simp at ho
      · split at ho
        · split at ho <;> simp at ho
        · rename_i h1 h2
          split at ho
          · simp at ho
          · rename_i hx
            simp [h1, h2, hs, first] at hx ⊢
            omega
  refine ⟨hsus, ?_⟩
  cases hi.within with
  | inl x => exact absurd hsus x
  | inr x => rw [hlim] at x; exact x

/-- Il tempo scaduto non libera la quota. -/
theorem unknown_holds {l : Ledger} {id : Nat} :
    (markUnknown l id).1.reserved = l.reserved ∧ (markUnknown l id).1.consumed = l.consumed := by
  unfold markUnknown
  split
  · exact ⟨rfl, rfl⟩
  · split <;> exact ⟨rfl, rfl⟩

/-- Senza la prova che il lavoro non è partito, annullare non cambia nulla. -/
theorem cancel_needs_proof {l : Ledger} {id : Nat} : (cancel l id false).1 = l := by
  unfold cancel
  split
  · rfl
  · split <;> simp

end Caronte
