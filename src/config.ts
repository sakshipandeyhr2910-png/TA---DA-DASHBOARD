// Submissions reopened (2026-12-04) with a date cutoff: claims may only cover dates up to and
// including CLAIM_CUTOFF_DATE. Anything involving 31 Oct 2026 or later is rejected (UI + api/turso.js).
// To freeze all new submissions again set SUBMISSIONS_CLOSED = true here and CLAIM_SUBMISSIONS_CLOSED=true
// in the Vercel env.
export const SUBMISSIONS_CLOSED = false;
export const CLAIM_CUTOFF_DATE = '2026-10-30';
// Assignments exempt from the cutoff (HR-approved exceptions). A claim that includes any of these
// may be submitted for dates after CLAIM_CUTOFF_DATE. Mirrored in api/turso.js.
export const CUTOFF_EXEMPT_ASSIGNMENT_IDS = ['267777']; // TADA-2026-00620
export const CLAIM_CUTOFF_MSG = 'Claims can only be submitted for dates up to 30 Oct 2026. Claims involving November 2026 or later are not accepted on this dashboard.';
