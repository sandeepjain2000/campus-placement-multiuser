'use client';

function formatMonth(value) {
  if (!value) return '';
  const [year, month] = String(value).split('-');
  if (!year || !month) return value;
  const date = new Date(Number(year), Number(month) - 1, 1);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-IN', { month: 'short', year: 'numeric' });
}

export default function StudentCertificationsReadOnly({ certifications = [], emptyText = 'No certifications added yet.' }) {
  if (!certifications.length) {
    return <p className="text-muted-foreground m-0 text-sm">{emptyText}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {certifications.map((row) => (
        <article key={row.id || row.name} className="rounded-lg border p-3">
          <div className="font-semibold">{row.name}</div>
          <div className="text-muted-foreground text-xs">
            {[row.issuer, [formatMonth(row.issueMonth), formatMonth(row.expiryMonth)].filter(Boolean).join(' – ')].filter(Boolean).join(' · ')}
          </div>
          {row.credentialId ? <div className="mt-1 text-sm">Credential ID: {row.credentialId}</div> : null}
          {row.credentialUrl ? (
            <a className="mt-1 block text-sm break-all" href={row.credentialUrl} target="_blank" rel="noreferrer">
              {row.credentialUrl}
            </a>
          ) : null}
          {row.description ? <p className="mt-2 mb-0 text-sm whitespace-pre-wrap">{row.description}</p> : null}
        </article>
      ))}
    </div>
  );
}
