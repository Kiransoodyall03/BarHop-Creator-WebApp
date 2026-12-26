import React, { useEffect, useState } from 'react';
import {
  getReportedPhoto,
  reasonMismatch,
  REPORT_LIMIT,
  resolveReport,
} from '../../firebase/reportService';
import AdminActionButton, { SUSPEND_NOTE } from './AdminActionButton';
import { useError } from '../../context/ErrorContext';
import {
  BrandButton,
  BrandSpinner,
  chipClasses,
  PANEL,
  PanelTitle,
  WELL,
} from '../ui/Brand';

// What the message really says, from the server, beside the reporter's words.
function ActualMessage({ report }) {
  const { actualText, actualSenderId, reasons } = report;
  if (actualText === undefined) {
    return (
      <p className="font-mono text-sm text-brand-orange">
        The real message has not been checked. Do not rely on the words above
        alone.
      </p>
    );
  }
  if (actualText === null) {
    return (
      <p className="font-mono text-sm text-brand-orange">
        The real message is gone, so these words cannot be confirmed.
      </p>
    );
  }
  const mismatch = reasons.some((r) =>
    reasonMismatch(r, actualSenderId, actualText)
  );
  return (
    <div className={`${WELL} flex flex-col gap-2`}>
      <p className="font-mono text-xs font-bold uppercase text-white/50">
        What the message really says
      </p>
      <p className="whitespace-pre-wrap break-words font-mono text-sm text-white">
        {actualText || '(no text)'}
      </p>
      <p className="break-all font-mono text-xs text-white/50">
        Real sender: {actualSenderId || 'not known'}
      </p>
      {mismatch && (
        <p role="alert" className="font-mono text-sm font-bold text-brand-pink">
          This does not match what was reported. The report may be false.
        </p>
      )}
    </div>
  );
}

function ReportCard({ report, onOpenPerson }) {
  const { showError } = useError();
  const { chat, personId, memoryId } = report;
  const isPhoto = !chat && !personId;
  // undefined = still loading, null = deleted by its owner.
  const [photo, setPhoto] = useState(isPhoto ? undefined : null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isPhoto) return undefined;
    let current = true;
    getReportedPhoto(memoryId)
      .then((data) => current && setPhoto(data))
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isPhoto is derived from memoryId
  }, [memoryId]);

  const settle = async (remove) => {
    setBusy(true);
    try {
      await resolveReport(report, remove);
    } catch (error) {
      showError(`Could not save that decision. ${error.message}`);
      setBusy(false);
    }
  };

  // Written by the reporter's phone, so it is only a lead to look up.
  const claimedSender =
    chat &&
    !report.actualSenderId &&
    report.reasons
      .map((r) => r.match(/^Chat message from ([^:\s]+): /)?.[1])
      .find(Boolean);

  const accountId = report.actualSenderId || personId;
  const reports = report.reportIds.length;
  return (
    <li className={`${PANEL} flex flex-col gap-4`} data-testid="report">
      <div className="flex flex-wrap items-center gap-2">
        <span className={chipClasses('danger')}>
          {reports} {reports === 1 ? 'report' : 'reports'}
        </span>
        {photo?.hidden && (
          <span className={chipClasses('warn')}>Hidden for now</span>
        )}
        <span className="font-mono text-xs text-white/50">
          {chat ? 'Chat message' : personId ? 'Person' : 'Photo'} ·{' '}
          {report.latest
            ? new Date(report.latest).toLocaleString()
            : 'just now'}
        </span>
      </div>

      {photo === undefined && !failed && <BrandSpinner />}
      {photo && (
        <>
          <div className="flex gap-3">
            {[photo.backUrl, photo.frontUrl].map((url, i) => (
              <img
                key={url}
                src={url}
                alt={i === 0 ? 'Reported venue view' : 'Reported selfie'}
                className="h-56 rounded-lg object-cover"
              />
            ))}
          </div>
          <p className="font-mono text-sm text-white/80">
            {photo.ownerName} at {photo.venueName} · {photo.visibility}
          </p>
          <p className="break-all font-mono text-xs text-white/50">
            Account: {photo.ownerId}
          </p>
        </>
      )}
      {isPhoto && (photo === null || failed) && (
        <p className="font-mono text-sm text-white/60">
          {failed
            ? 'This photo could not be loaded.'
            : 'The owner has already deleted this photo.'}
        </p>
      )}

      {personId && (
        <p className="break-all font-mono text-xs text-white/50">
          Account: {personId}
        </p>
      )}

      <p className="-mb-2 font-mono text-xs font-bold uppercase text-white/50">
        What was reported
      </p>
      <ul className={`${WELL} flex flex-col gap-1`}>
        {report.reasons.map((reason) => (
          <li
            key={reason}
            className="break-words font-mono text-sm text-white/80"
          >
            {reason}
          </li>
        ))}
      </ul>
      {chat && <ActualMessage report={report} />}

      <div className="flex flex-wrap gap-3">
        {(chat || photo) && (
          <BrandButton
            variant="danger"
            size="sm"
            disabled={busy}
            onClick={() => settle(true)}
          >
            {chat ? 'Delete message' : 'Hide photo'}
          </BrandButton>
        )}
        {(chat || photo !== undefined) && (
          <BrandButton
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => settle(false)}
          >
            {chat || photo ? 'Keep' : 'Clear report'}
          </BrandButton>
        )}
        {photo && (
          <>
            <AdminActionButton
              action="deletePhoto"
              id={memoryId}
              label="Delete photo"
              name={`from ${photo.ownerName}`}
              variant="danger"
              note="This removes the photo and its files for good. It cannot be undone."
              onDone={() => {
                setPhoto(null);
                settle(false);
              }}
            />
            <AdminActionButton
              action="suspendUser"
              id={photo.ownerId}
              label="Suspend account"
              name={photo.ownerName || photo.ownerId}
              onDone={() =>
                getReportedPhoto(memoryId)
                  .then(setPhoto)
                  .catch(() => setFailed(true))
              }
              variant="danger"
              note={SUSPEND_NOTE}
            />
          </>
        )}
        {accountId && (
          <AdminActionButton
            action="suspendUser"
            id={accountId}
            label="Suspend account"
            name={accountId}
            variant="danger"
            note={SUSPEND_NOTE}
          />
        )}
        {(claimedSender || personId) && (
          <BrandButton
            variant="outline"
            size="sm"
            onClick={() => onOpenPerson(claimedSender || personId)}
          >
            {personId ? 'Look up person' : 'Look up sender'}
          </BrandButton>
        )}
      </div>
      {claimedSender && (
        <p className="font-mono text-xs text-white/50">
          The sender ID comes from the reporter. Check it before you suspend
          anyone.
        </p>
      )}
    </li>
  );
}

/** `reports` is null while loading; the page owns the listener for its count. */
function ReportsTab({ reports, capped, failed, onOpenPerson }) {
  return (
    <div className="flex flex-col gap-6">
      <PanelTitle
        title="Reports"
        subtitle="Photos, chat messages and people reported in the app. Three reports hide a photo until you decide."
      />
      {capped && (
        <p className="font-mono text-sm text-brand-orange">
          Showing the newest {REPORT_LIMIT} reports only. Older ones appear as
          you clear these.
        </p>
      )}
      {failed && (
        <p className="font-mono text-sm text-brand-pink">
          Reports could not be loaded.
        </p>
      )}
      {reports === null && !failed && <BrandSpinner />}
      {reports?.length === 0 && (
        <p className={`${WELL} font-mono text-sm text-white/55`}>
          Nothing to review.
        </p>
      )}
      <ul className="flex flex-col gap-5">
        {reports?.map((report) => (
          <ReportCard
            key={report.memoryId}
            report={report}
            onOpenPerson={onOpenPerson}
          />
        ))}
      </ul>
    </div>
  );
}

export default ReportsTab;
