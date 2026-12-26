import React, { useId, useState } from 'react';
import { runAdminAction } from '../../firebase/adminService';
import { useError } from '../../context/ErrorContext';
import {
  BrandButton,
  BrandInput,
  BrandLabel,
  BrandTextarea,
  WELL,
} from '../ui/Brand';

export const SUSPEND_NOTE =
  'They cannot sign in, and their public photos and venues are hidden. You can restore them under Venues & Owners. A Paystack plan keeps charging until you cancel it in Paystack.';

/**
 * A button for one server admin action. Actions that need a reason open a small
 * form first; approve and restore run straight away.
 *
 * @param {Object} props
 * @param {string} props.action Name of the adminAction action.
 * @param {string} props.id What it acts on.
 * @param {string} props.label Button text.
 * @param {string} props.name Who or what it acts on, for screen readers.
 * @param {string} [props.note] What will happen, shown above the form.
 * @param {string} [props.confirmText] Text to type before it can run.
 * @param {Function} [props.onDone] Called after it worked.
 */
function AdminActionButton({
  action,
  id,
  label,
  name,
  note,
  confirmText,
  variant = 'outline',
  onDone,
}) {
  const { showError, showSuccess } = useError();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [months, setMonths] = useState('3');
  const [typed, setTyped] = useState('');

  const needsReason = /^(suspend|delete|comp)/.test(action);
  const needsMonths = action === 'compVenue';
  const monthCount = Number(months);
  const valid =
    (!needsReason || reason.trim().length >= 3) &&
    (!needsMonths ||
      (Number.isInteger(monthCount) && monthCount >= 1 && monthCount <= 12)) &&
    (!confirmText || typed.trim().toLowerCase() === confirmText.toLowerCase());

  const run = async () => {
    setBusy(true);
    try {
      await runAdminAction({
        action,
        id,
        ...(needsReason ? { reason: reason.trim() } : {}),
        ...(needsMonths ? { months: monthCount } : {}),
      });
      setOpen(false);
      setReason('');
      setTyped('');
      showSuccess(`${label}: done for ${name}.`);
      onDone?.();
    } catch (error) {
      showError(`${label} failed. ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <BrandButton
        variant={variant}
        size="sm"
        disabled={busy}
        aria-label={`${label} ${name}`}
        onClick={() => (needsReason ? setOpen(true) : run())}
      >
        {busy ? 'Working…' : label}
      </BrandButton>
    );
  }

  return (
    <form
      aria-label={`${label} ${name}`}
      className={`${WELL} flex w-full min-w-[15rem] max-w-md flex-col gap-3`}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !busy) run();
      }}
    >
      <p className="break-words font-mono text-sm text-white/80">
        <strong>
          {label}: {name}
        </strong>
        {note && <span className="block text-white/60">{note}</span>}
      </p>
      {needsMonths && (
        <div>
          <BrandLabel htmlFor={`${fieldId}-months`}>
            Months (1 to 12)
          </BrandLabel>
          <BrandInput
            id={`${fieldId}-months`}
            type="number"
            min="1"
            max="12"
            step="1"
            value={months}
            onChange={(e) => setMonths(e.target.value)}
          />
        </div>
      )}
      <div>
        <BrandLabel htmlFor={`${fieldId}-reason`}>
          Reason (at least 3 letters)
        </BrandLabel>
        <BrandTextarea
          id={`${fieldId}-reason`}
          rows={2}
          maxLength={500}
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      {confirmText && (
        <div>
          <BrandLabel
            htmlFor={`${fieldId}-typed`}
            className="break-all normal-case"
          >
            Type {confirmText} to confirm
          </BrandLabel>
          <BrandInput
            id={`${fieldId}-typed`}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck="false"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <BrandButton
          type="submit"
          variant={variant}
          size="sm"
          disabled={!valid || busy}
        >
          {busy ? 'Working…' : `Confirm: ${label}`}
        </BrandButton>
        <BrandButton
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => setOpen(false)}
        >
          Cancel
        </BrandButton>
      </div>
    </form>
  );
}

export default AdminActionButton;
