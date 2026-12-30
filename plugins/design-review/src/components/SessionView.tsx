import {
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
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Typography from '@material-ui/core/Typography';
import {
  SessionEntry,
  SessionState,
  RESULT_TEXT,
} from 'backstage-plugin-design-review-common';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { designReviewApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { asInput, documentLink, outcomeDetails, when } from '../sessions';
import { OutcomeDialog } from './OutcomeDialog';
import { StatusLabel } from './StatusLabel';

const Caption = ({ children }: { children: React.ReactNode }) => (
  <Typography variant="caption" color="textSecondary" component="div">
    {children}
  </Typography>
);

const EntryTitle = ({ entry, root }: { entry: SessionEntry; root: string }) => {
  if (entry.type === 'hidden')
    return <Caption>A document that you may not read</Caption>;
  if (entry.item)
    return (
      <>
        <Link to={documentLink(root, entry.item)}>{entry.title}</Link>
        <Caption>
          {entry.item.path}
          {entry.item.revision && ` · revision ${entry.item.revision}`}
        </Caption>
      </>
    );
  return (
    <>
      {entry.url ? <Link to={entry.url}>{entry.title}</Link> : entry.title}
      <Caption>
        {entry.type === 'topic'
          ? 'Topic'
          : 'No longer in the list: the file was moved, renamed or deleted, or its repository is turned off'}
      </Caption>
    </>
  );
};

export const SessionView = () => {
  const { id } = useParams();
  const api = useApi(designReviewApiRef);
  const alerts = useApi(alertApiRef);
  const root = useRouteRef(rootRouteRef)();
  const [deciding, setDeciding] = useState<SessionEntry>();
  const { value, loading, error, retry } = useAsyncRetry(
    () => api.getSessions(),
    [api],
  );
  if (loading && !value) return <Progress />;
  if (error) return <ResponseErrorPanel error={error} />;
  const session = value?.sessions.find(s => s.id === id);
  if (!value || !session)
    return <EmptyState missing="content" title="No such session" />;

  const { canManage } = value;
  const setState = async (state: SessionState) => {
    try {
      await api.saveSession({ ...asInput(session), state }, session.id);
    } catch (e) {
      alerts.post({ message: String(e), severity: 'error' });
    }
    retry();
  };
  const planned = session.state === 'planned';
  const states = { planned: '', done: 'Done. ', cancelled: 'Cancelled. ' };

  return (
    <>
      <InfoCard
        title={session.title}
        subheader={
          <>
            {states[session.state]}
            {when(session.startsAt)}
            {session.place && ' · '}
            {session.place && /^https?:\/\/\S+$/.test(session.place) ? (
              <Link to={session.place}>{session.place}</Link>
            ) : (
              session.place
            )}
          </>
        }
      >
        {canManage && (
          <Box display="flex" flexWrap="wrap" mb={2} style={{ gap: 8 }}>
            {planned ? (
              <>
                <LinkButton
                  variant="outlined"
                  to={`${root}/sessions/${session.id}/edit`}
                >
                  Edit
                </LinkButton>
                <Button variant="outlined" onClick={() => setState('done')}>
                  Mark as done
                </Button>
                <Button onClick={() => setState('cancelled')}>
                  Cancel the session
                </Button>
              </>
            ) : (
              <Button variant="outlined" onClick={() => setState('planned')}>
                Open again
              </Button>
            )}
          </Box>
        )}
        {session.entries.length ? (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>To decide</TableCell>
                <TableCell>Status now</TableCell>
                <TableCell>Waits for</TableCell>
                <TableCell>Outcome</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {session.entries.map((e, i) => (
                <TableRow key={e.id}>
                  <TableCell>{i + 1}</TableCell>
                  <TableCell>
                    <EntryTitle entry={e} root={root} />
                  </TableCell>
                  <TableCell>
                    {e.item && <StatusLabel item={e.item} />}
                  </TableCell>
                  <TableCell>{e.item?.gate ?? e.item?.deferredUntil}</TableCell>
                  <TableCell>
                    {e.outcomes.map((o, n) => (
                      <Box key={o.id} mb={1}>
                        {n === 0 ? (
                          <strong>{RESULT_TEXT[o.result]}</strong>
                        ) : (
                          <s>{RESULT_TEXT[o.result]}</s>
                        )}
                        <Caption>{outcomeDetails(o)}</Caption>
                      </Box>
                    ))}
                    {canManage &&
                      session.state !== 'cancelled' &&
                      e.type !== 'hidden' && (
                        <Button size="small" onClick={() => setDeciding(e)}>
                          {e.outcomes.length ? 'Correct' : 'Record outcome'}
                        </Button>
                      )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Typography>The agenda is empty.</Typography>
        )}
      </InfoCard>
      <Box mt={2}>
        <Link to={`${root}/sessions`}>All sessions</Link>
      </Box>
      {deciding && (
        <OutcomeDialog
          sessionId={session.id}
          entry={deciding}
          onClose={saved => {
            setDeciding(undefined);
            if (saved) retry();
          }}
        />
      )}
    </>
  );
};
