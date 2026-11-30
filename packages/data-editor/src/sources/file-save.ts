/** Owns the submission from its first validation through its last acknowledgement. */
export async function submitFileSave(owner: { current: symbol | null }, write: (owns: () => boolean) => Promise<void>): Promise<void> {
  if (owner.current !== null) return;
  const token = Symbol();
  owner.current = token;
  const owns = () => owner.current === token;
  try {
    await write(owns);
  } finally {
    if (owns()) owner.current = null;
  }
}
