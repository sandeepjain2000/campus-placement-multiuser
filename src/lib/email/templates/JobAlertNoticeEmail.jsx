import { Button, Link, Section, Text } from '@react-email/components';
import { PlacementHubLayout, emailStyles } from './PlacementHubLayout';

/**
 * Generic "new alerts" notice. Deliberately carries no opportunity title, employer, grades or personal data.
 * @param {{ alertsLink?: string }} props
 */
export function JobAlertNoticeEmail({ alertsLink = '' }) {
  return (
    <PlacementHubLayout preview="You have new alerts on PlacementHub" title="You have new alerts">
      <Text style={emailStyles.paragraph}>Hello,</Text>
      <Text style={emailStyles.paragraph}>
        A new opportunity alert is waiting for you on PlacementHub. Sign in and open your Alerts to read it.
      </Text>
      {alertsLink ? (
        <>
          <Section style={{ textAlign: 'center', margin: '28px 0' }}>
            <Button href={alertsLink} style={emailStyles.button}>
              Open Alerts
            </Button>
          </Section>
          <Text style={emailStyles.muted}>
            If the button does not work, copy and paste this address into your browser:
            <br />
            <Link href={alertsLink} style={{ color: emailStyles.brand.indigo, wordBreak: 'break-all' }}>
              {alertsLink}
            </Link>
          </Text>
        </>
      ) : null}
      <Text style={emailStyles.muted}>
        You are receiving this because you turned on email alerts. You can turn them off at any time from the
        Alerts page. This does not change any other email you receive from PlacementHub.
      </Text>
    </PlacementHubLayout>
  );
}
