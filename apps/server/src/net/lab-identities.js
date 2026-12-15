// Match the exact account namespaces issued by GM Land, including old tester names.
export function isLabStaffLogin(username) {
  return /^staff_[a-f0-9]{20}$/i.test(username);
}

export function isReservedLabLogin(username) {
  return isLabStaffLogin(username)
    || /^(?:architect|tester[a-f0-9]{8}|lab_[a-z0-9_-]{1,24})$/i.test(username);
}
