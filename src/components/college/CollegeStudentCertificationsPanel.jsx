'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import StudentCertificationsReadOnly from '@/components/student/StudentCertificationsReadOnly';

export default function CollegeStudentCertificationsPanel({ studentId }) {
  const rootRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [state, setState] = useState({ loading: false, loaded: false, available: true, certifications: [], error: '' });

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setVisible(true);
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !studentId || state.loaded) return undefined;
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: '' }));
    (async () => {
      try {
        const res = await fetch(`/api/college/students/${encodeURIComponent(studentId)}/certifications`, { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) throw new Error(json.error || 'Could not load certifications.');
        setState({
          loading: false,
          loaded: true,
          available: json.available !== false,
          certifications: Array.isArray(json.certifications) ? json.certifications : [],
          error: '',
        });
      } catch (err) {
        if (!cancelled) setState({ loading: false, loaded: true, available: true, certifications: [], error: err.message || 'Could not load certifications.' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, studentId, state.loaded]);

  return (
    <div ref={rootRef}>
      {state.loading || !state.loaded ? <p className="text-muted-foreground m-0 text-sm">Loading certifications…</p> : null}
      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      {state.loaded && !state.error && state.available === false ? (
        <p className="text-muted-foreground m-0 text-sm">Certifications are not available yet.</p>
      ) : null}
      {state.loaded && !state.error && state.available !== false ? (
        <StudentCertificationsReadOnly certifications={state.certifications} />
      ) : null}
      <p className="text-muted-foreground mt-3 mb-0 text-xs">Student-entered. Not independently verified.</p>
    </div>
  );
}
