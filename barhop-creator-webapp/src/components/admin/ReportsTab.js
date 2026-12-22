import React, { useEffect, useState } from 'react';
import {
  getReportedPhoto,
  resolveReport,
  subscribeToReports,
} from '../../firebase/reportService';
import { useError } from '../../context/ErrorContext';
import {
  BrandButton,
  BrandSpinner,
  chipClasses,
  PANEL,
  PanelTitle,
  WELL,
} from '../ui/Brand';

function ReportCard({ report }) {
  const { showError } = useError();
  // undefined = still loading, null = deleted by its owner.
  const [photo, setPhoto] = useState(report.chat ? null : undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { chat, memoryId } = report;

  useEffect(() => {
    if (chat) return undefined;
    let current = true;
    getReportedPhoto(memoryId)
      .then((data) => current && setPhoto(data))
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chat is derived from memoryId
  }, [memoryId]);

  const settle = async (remove) => {
    setBusy(true);
    try {
      await resolveReport(report, remove, Boolean(photo));
    } catch {
      showError('Could not save that decision. Check admin access.');
      setBusy(false);
    }
  };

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
          {chat ? 'Chat message' : 'Photo'} ·{' '}
          {report.latest ? new Date(report.latest).toLocaleString() : 'just now'}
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
      {!chat && (photo === null || failed) && (
        <p className="font-mono text-sm text-white/60">
          {failed
            ? 'This photo could not be loaded.'
            : 'The owner has already deleted this photo.'}
        </p>
      )}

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
      </div>
    </li>
  );
}

function ReportsTab() {
  const { showError } = useError();
  const [reports, setReports] = useState(null);

  useEffect(
    () =>
      subscribeToReports(setReports, () => {
        setReports([]);
        showError('Could not load reports. Check admin access.');
      }),
    [showError]
  );

  return (
    <div className="flex flex-col gap-6">
      <PanelTitle
        title="Reports"
        subtitle="Photos and chat messages people reported in the app. Three reports hide a photo until you decide. To suspend someone, disable their account ID in Firebase Authentication."
      />
      {reports === null && <BrandSpinner />}
      {reports?.length === 0 && (
        <p className={`${WELL} font-mono text-sm text-white/55`}>
          Nothing to review.
        </p>
      )}
      <ul className="flex flex-col gap-5">
        {reports?.map((report) => (
          <ReportCard key={report.memoryId} report={report} />
        ))}
      </ul>
    </div>
  );
}

export default ReportsTab;
