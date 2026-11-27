/*
  PASSWORD STRENGTH CHECKER.
  Looks at a password and returns:
  - the list of rules and whether each one is met (for the checklist under the box)
  - a score from 0 to 4 and a label like "Weak" or "Strong" (for the colored bar)
  Sign up only works when every rule is met. Supabase checks the same rules
  on its side too, so nobody can skip them.
*/

export type PasswordRule = { label: string; met: boolean };

export function checkPassword(password: string) {
  const rules: PasswordRule[] = [
    { label: 'At least 8 characters', met: password.length >= 8 },
    { label: 'An uppercase and a lowercase letter', met: /[A-Z]/.test(password) && /[a-z]/.test(password) },
    { label: 'A number', met: /[0-9]/.test(password) },
    { label: 'A symbol like ! ? # @', met: /[^A-Za-z0-9]/.test(password) },
  ];

  // Count how many rules are met: 0, 1, 2, 3 or 4.
  const score = rules.filter((rule) => rule.met).length;
  const labels = ['Too weak', 'Weak', 'Okay', 'Good', 'Strong'];

  return {
    rules,
    score,
    label: labels[score],
    allMet: score === rules.length,
  };
}