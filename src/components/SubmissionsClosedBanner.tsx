import { SUBMISSIONS_CLOSED, CLAIM_CUTOFF_MSG } from '../config';

// Shown on the login page and at the top of the claim form. While submissions are fully frozen it
// says so; otherwise it announces the claim-date cutoff.
export default function SubmissionsClosedBanner({ className = '' }: { className?: string }) {
  return (
    <div role="alert" className={`flex items-start gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 ${className}`}>
      <span className="text-lg leading-none" aria-hidden="true">⚠️</span>
      <div>
        <p className="text-sm font-semibold text-amber-800">
          {SUBMISSIONS_CLOSED ? 'New claim submissions are closed' : 'Claims accepted only up to 30 Oct 2026'}
        </p>
        <p className="text-xs text-amber-700 mt-0.5">
          {SUBMISSIONS_CLOSED
            ? 'New TA/DA claims can no longer be submitted from this dashboard. Kindly use the new TADA dashboard from RMS to submit your claims.'
            : CLAIM_CUTOFF_MSG + ' Kindly use the new TADA dashboard from RMS for later dates.'}
        </p>
      </div>
    </div>
  );
}
