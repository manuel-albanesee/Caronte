// Mutante intenzionale: stesso contratto, sottrazione extra nel ramo ammesso.
method ReserveMutant(consumed: int, reserved: int, limit: int, quota: int, suspended: bool)
    returns (accepted: bool, result: int)
  requires 0 <= consumed && 0 <= reserved && 0 <= limit && 0 <= quota
  modifies {}
  ensures result >= 0
  ensures accepted <==> !suspended && consumed + reserved + quota <= limit
  ensures accepted ==> result == reserved + quota
  ensures !accepted ==> result == reserved
  decreases 0
{
  if suspended || consumed + reserved + quota > limit {
    accepted, result := false, reserved;
  } else {
    accepted, result := true, reserved + quota - 1;
  }
}
