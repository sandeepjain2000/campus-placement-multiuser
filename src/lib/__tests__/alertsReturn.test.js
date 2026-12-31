import { ALERTS_RETURN_PATH, ALERTS_RETURN_QUERY, isAlertsReturn } from '@/lib/alertsReturn';

const q = (s) => new URLSearchParams(s);

describe('alerts return allowlist (D11, AC-40)', () => {
  test('the one allowed value, plain or encoded once', () => {
    expect(isAlertsReturn(q('next=/dashboard/alerts'))).toBe(true);
    expect(isAlertsReturn(q('next=%2Fdashboard%2Falerts'))).toBe(true);
    expect(isAlertsReturn(q(ALERTS_RETURN_QUERY))).toBe(true);
    expect(isAlertsReturn(q('email=a%40b.test&next=%2Fdashboard%2Falerts&force=1'))).toBe(true);
  });

  test.each([
    ['empty', 'next='],
    ['missing', 'email=a%40b.test'],
    ['double encoded', 'next=%252Fdashboard%252Falerts'],
    ['trailing slash', 'next=%2Fdashboard%2Falerts%2F'],
    ['query on the path', 'next=%2Fdashboard%2Falerts%3Fx%3D1'],
    ['hash on the path', 'next=%2Fdashboard%2Falerts%23x'],
    ['extra path', 'next=%2Fdashboard%2Falerts%2Fextra'],
    ['dot dot', 'next=%2Fdashboard%2Falerts%2F..%2Fadmin'],
    ['encoded dot dot', 'next=%2Fdashboard%2Falerts%2F%2e%2e'],
    ['other dashboard path', 'next=%2Fdashboard%2Fstudent'],
    ['admin path', 'next=%2Fdashboard%2Fadmin'],
    ['absolute url', 'next=https%3A%2F%2Fevil.test%2Fdashboard%2Falerts'],
    ['protocol relative', 'next=%2F%2Fevil.test'],
    ['scheme', 'next=javascript%3Aalert(1)'],
    ['backslash', 'next=%5Cdashboard%5Calerts'],
    ['upper case', 'next=%2FDashboard%2FAlerts'],
    ['leading space', 'next=%20%2Fdashboard%2Falerts'],
    ['trailing space', 'next=%2Fdashboard%2Falerts%20'],
    ['newline', 'next=%2Fdashboard%2Falerts%0A'],
    ['null byte', 'next=%2Fdashboard%2Falerts%00'],
    ['repeated parameter, valid first', 'next=%2Fdashboard%2Falerts&next=%2Fdashboard%2Fadmin'],
    ['repeated parameter, valid last', 'next=%2Fdashboard%2Fadmin&next=%2Fdashboard%2Falerts'],
    ['repeated identical parameter', 'next=%2Fdashboard%2Falerts&next=%2Fdashboard%2Falerts'],
    ['very long', `next=${'a'.repeat(5000)}`],
    ['another key', 'redirect=%2Fdashboard%2Falerts'],
    ['callbackUrl key', 'callbackUrl=%2Fdashboard%2Falerts'],
  ])('rejects %s', (_n, qs) => {
    expect(isAlertsReturn(q(qs))).toBe(false);
  });

  test('safe against missing or odd input', () => {
    expect(isAlertsReturn(null)).toBe(false);
    expect(isAlertsReturn(undefined)).toBe(false);
    expect(isAlertsReturn({})).toBe(false);
    expect(isAlertsReturn('next=/dashboard/alerts')).toBe(false);
  });

  test('the allowlist is the single exact path', () => {
    expect(ALERTS_RETURN_PATH).toBe('/dashboard/alerts');
  });
});
