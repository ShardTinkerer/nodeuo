const pendingAccounts = new WeakSet();

export function isCharacterMutationPending(account) {
  return !!account && pendingAccounts.has(account);
}

export function acquireCharacterMutation(account) {
  if (!account || pendingAccounts.has(account)) return false;
  pendingAccounts.add(account);
  return true;
}

export function releaseCharacterMutation(account) { pendingAccounts.delete(account); }
