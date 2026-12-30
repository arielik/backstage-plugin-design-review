import {
  CopyTextButton,
  EmptyState,
  InfoCard,
  Link,
  LinkButton,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { alertApiRef, useApi, useRouteRef } from '@backstage/core-plugin-api';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import Chip from '@material-ui/core/Chip';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Typography from '@material-ui/core/Typography';
import {
  FollowUp,
  ReviewSession,
  RESULT_TEXT,
} from 'backstage-plugin-design-review-common';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { designReviewApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { documentLink, outcomeDetails, when } from '../sessions';

const SessionTable = (props: { root: string; sessions: ReviewSession[] }) => (
  <Table size="small">
    <TableHead>
      <TableRow>
        <TableCell>Session</TableCell>
        <TableCell>When</TableCell>
        <TableCell>Agenda</TableCell>
        <TableCell>Decided</TableCell>
      </TableRow>
    </TableHead>
    <TableBody>
      {props.sessions.map(s => (
        <TableRow key={s.id}>
          <TableCell>
            <Link to={`${props.root}/sessions/${s.id}`}>{s.title}</Link>{' '}
            {s.state === 'cancelled' && <Chip size="small" label="Cancelled" />}
          </TableCell>
          <TableCell>{when(s.startsAt)}</TableCell>
          <TableCell>
            {s.entries.length === 1 ? '1 item' : `${s.entries.length} items`}
          </TableCell>
          <TableCell>
            {s.entries.filter(e => e.outcomes.length).length}
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);

const FollowUps = (props: {
  root: string;
  followUps: FollowUp[];
  canManage: boolean;
  onClose: (f: FollowUp) => void;
}) => (
  <InfoCard
    title={`Follow-up (${props.followUps.length})`}
    subheader="Decided in a session, but the file does not say so yet. A line goes away when the change lands."
  >
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>Document</TableCell>
          <TableCell>Decision</TableCell>
          <TableCell>The file says</TableCell>
          <TableCell>What to do</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {props.followUps.map(f => (
          <TableRow key={f.outcome.id}>
            <TableCell>
              {f.item ? (
                <Link to={documentLink(props.root, f.item)}>{f.title}</Link>
              ) : (
                f.title
              )}
              <Typography
                variant="caption"
                color="textSecondary"
                component="div"
              >
                {f.item?.project}
              </Typography>
            </TableCell>
            <TableCell>
              {RESULT_TEXT[f.outcome.result]}
              <Typography
                variant="caption"
                color="textSecondary"
                component="div"
              >
                {outcomeDetails(f.outcome)} in{' '}
                <Link to={`${props.root}/sessions/${f.sessionId}`}>
                  {f.sessionTitle}
                </Link>
              </Typography>
            </TableCell>
            <TableCell>
              {f.item ? f.item.status ?? 'No status' : 'Not in the list'}
            </TableCell>
            <TableCell>
              {f.command ? (
                <Box display="flex" alignItems="center">
                  <Typography
                    variant="body2"
                    component="code"
                    style={{ fontFamily: 'monospace', wordBreak: 'break-word' }}
                  >
                    {f.command}
                  </Typography>
                  <CopyTextButton
                    text={f.command}
                    tooltipText="Command copied"
                    aria-label="Copy the command"
                  />
                </Box>
              ) : (
                `Set the status to ${f.expected}`
              )}
              {props.canManage && (
                <Button size="small" onClick={() => props.onClose(f)}>
                  Take off the list
                </Button>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </InfoCard>
);

export const SessionsView = () => {
  const api = useApi(designReviewApiRef);
  const alerts = useApi(alertApiRef);
  const root = useRouteRef(rootRouteRef)();
  const { value, loading, error, retry } = useAsyncRetry(
    () => api.getSessions(),
    [api],
  );
  if (loading && !value) return <Progress />;
  if (error) return <ResponseErrorPanel error={error} />;
  if (!value) return null;

  const { sessions, followUps, canManage } = value;
  const planned = sessions.filter(s => s.state === 'planned');
  const past = sessions.filter(s => s.state !== 'planned').reverse();
  const plan = canManage && (
    <LinkButton color="primary" variant="contained" to={`${root}/sessions/new`}>
      Plan a session
    </LinkButton>
  );
  const close = async (f: FollowUp) => {
    try {
      await api.closeFollowUp(f.outcome.id);
      retry();
    } catch (e) {
      alerts.post({ message: String(e), severity: 'error' });
    }
  };

  if (!sessions.length)
    return (
      <EmptyState
        missing="content"
        title="No review sessions yet"
        description="A session has a date and a list of documents to decide on."
        action={plan || undefined}
      />
    );
  return (
    <>
      {plan && <Box mb={2}>{plan}</Box>}
      <InfoCard title="Planned">
        {planned.length ? (
          <SessionTable root={root} sessions={planned} />
        ) : (
          <Typography>No session is planned.</Typography>
        )}
      </InfoCard>
      {followUps.length > 0 && (
        <Box mt={3}>
          <FollowUps
            root={root}
            followUps={followUps}
            canManage={canManage}
            onClose={close}
          />
        </Box>
      )}
      {past.length > 0 && (
        <Box mt={3}>
          <InfoCard title="Past">
            <SessionTable root={root} sessions={past} />
          </InfoCard>
        </Box>
      )}
    </>
  );
};
