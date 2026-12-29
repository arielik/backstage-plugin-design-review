import {
  EmptyState,
  InfoCard,
  Link,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import Checkbox from '@material-ui/core/Checkbox';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import Grid from '@material-ui/core/Grid';
import IconButton from '@material-ui/core/IconButton';
import List from '@material-ui/core/List';
import ListItem from '@material-ui/core/ListItem';
import ListItemSecondaryAction from '@material-ui/core/ListItemSecondaryAction';
import ListItemText from '@material-ui/core/ListItemText';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import DownIcon from '@material-ui/icons/ArrowDownward';
import UpIcon from '@material-ui/icons/ArrowUpward';
import RemoveIcon from '@material-ui/icons/Close';
import {
  DesignReviewItem,
  EntryInput,
  ReviewSession,
} from 'backstage-plugin-design-review-common';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { designReviewApiRef } from '../api';
import {
  applyFilters,
  daysSince,
  groupOf,
  sortItems,
  waitingSince,
} from '../filter';
import { rootRouteRef } from '../routes';
import { plannedElsewhere, toLocalField } from '../sessions';

/** One line of the agenda on the screen. `input` is what a save sends. */
interface Line {
  key: string;
  title: string;
  detail: string;
  itemId?: string;
  /** An entry with an outcome is a record, so it cannot leave. */
  decided: boolean;
  input: EntryInput;
}

const lineOf = (item: DesignReviewItem): Line => ({
  key: item.id,
  title: item.title,
  detail: item.path,
  itemId: item.id,
  decided: false,
  input: { itemId: item.id },
});

const linesOf = (session?: ReviewSession): Line[] =>
  (session?.entries ?? []).map(e => ({
    key: e.id,
    title: e.type === 'hidden' ? 'A document that you may not read' : e.title,
    detail: e.item?.path ?? e.url ?? '',
    itemId: e.item?.id,
    decided: e.outcomes.length > 0,
    input: { id: e.id },
  }));

/** The next full hour a week from now: a start, not a proposal. */
function nextWeek(): Date {
  const date = new Date(Date.now() + 7 * 86_400_000);
  date.setMinutes(60, 0, 0);
  return date;
}

const SHOWN = 30;

const Form = (props: {
  items: DesignReviewItem[];
  sessions: ReviewSession[];
  session?: ReviewSession;
}) => {
  const { items, sessions, session } = props;
  const api = useApi(designReviewApiRef);
  const root = useRouteRef(rootRouteRef)();
  const navigate = useNavigate();
  const [title, setTitle] = useState(session?.title ?? '');
  const [startsAt, setStartsAt] = useState(
    toLocalField(session ? new Date(session.startsAt) : nextWeek()),
  );
  const [place, setPlace] = useState(session?.place ?? '');
  const [lines, setLines] = useState(() => linesOf(session));
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const [topic, setTopic] = useState('');
  const [topicUrl, setTopicUrl] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const elsewhere = plannedElsewhere(sessions, session?.id);
  const chosen = new Set(lines.map(l => l.itemId));
  const found = sortItems(
    applyFilters(items, { q: query, status: all ? undefined : 'Proposed' }),
  ).filter(i => !chosen.has(i.id));

  const move = (from: number, to: number) =>
    setLines(old => {
      const next = [...old];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  const addTopic = () => {
    const input = { title: topic.trim(), url: topicUrl.trim() || undefined };
    setLines(old => [
      ...old,
      {
        key: `topic-${Date.now()}`,
        title: input.title,
        detail: input.url ?? 'Topic',
        decided: false,
        input,
      },
    ]);
    setTopic('');
    setTopicUrl('');
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const id = await api.saveSession(
        {
          title,
          startsAt: new Date(startsAt).toISOString(),
          place,
          state: session?.state,
          version: session?.version,
          entries: lines.map(l => l.input),
        },
        session?.id,
      );
      navigate(`${root}/sessions/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  return (
    <Grid container spacing={3}>
      <Grid item xs={12} md={6}>
        <InfoCard title={session ? 'Edit the session' : 'Plan a session'}>
          <form onSubmit={save}>
            <TextField
              id="session-title"
              fullWidth
              required
              margin="dense"
              label="Title"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
            <TextField
              id="session-date"
              fullWidth
              required
              margin="dense"
              type="datetime-local"
              label="Date and time"
              value={startsAt}
              onChange={e => setStartsAt(e.target.value)}
              InputLabelProps={{ shrink: true }}
              helperText={`In your time zone, ${
                new Intl.DateTimeFormat().resolvedOptions().timeZone
              }. Others see it in theirs.`}
            />
            <TextField
              id="session-place"
              fullWidth
              margin="dense"
              label="Place or meeting link"
              value={place}
              onChange={e => setPlace(e.target.value)}
            />
            <Box mt={3}>
              <Typography variant="h6">Agenda ({lines.length})</Typography>
              {!lines.length && (
                <Typography color="textSecondary">
                  Add documents from the list, or a topic.
                </Typography>
              )}
              <List dense aria-label="Agenda">
                {lines.map((l, i) => (
                  <ListItem key={l.key} style={{ paddingRight: 130 }}>
                    <ListItemText
                      primary={`${i + 1}. ${l.title}`}
                      secondary={l.detail}
                    />
                    <ListItemSecondaryAction>
                      <IconButton
                        size="small"
                        aria-label={`Move up: ${l.title}`}
                        disabled={i === 0}
                        onClick={() => move(i, i - 1)}
                      >
                        <UpIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        aria-label={`Move down: ${l.title}`}
                        disabled={i === lines.length - 1}
                        onClick={() => move(i, i + 1)}
                      >
                        <DownIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        aria-label={`Remove: ${l.title}`}
                        disabled={l.decided}
                        onClick={() =>
                          setLines(old => old.filter(o => o.key !== l.key))
                        }
                      >
                        <RemoveIcon fontSize="small" />
                      </IconButton>
                    </ListItemSecondaryAction>
                  </ListItem>
                ))}
              </List>
            </Box>
            {error && (
              <Typography role="alert" color="error">
                {error}
              </Typography>
            )}
            <Box mt={2} display="flex" style={{ gap: 8 }}>
              <Button
                type="submit"
                color="primary"
                variant="contained"
                disabled={saving}
              >
                Save
              </Button>
              <Button
                component={Link}
                to={`${root}/sessions${session ? `/${session.id}` : ''}`}
              >
                Cancel
              </Button>
            </Box>
          </form>
        </InfoCard>
      </Grid>
      <Grid item xs={12} md={6}>
        <InfoCard title="Add documents">
          <TextField
            id="session-search"
            fullWidth
            margin="dense"
            label="Search"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          <FormControlLabel
            control={
              <Checkbox
                color="primary"
                checked={all}
                onChange={e => setAll(e.target.checked)}
              />
            }
            label="Also documents that are not Proposed"
          />
          <List
            dense
            aria-label="Documents to add"
            style={{ maxHeight: 420, overflowY: 'auto' }}
          >
            {found.slice(0, SHOWN).map(i => {
              const other = elsewhere.get(i.id);
              const since = waitingSince(i);
              return (
                <ListItem key={i.id} style={{ paddingRight: 90 }}>
                  <ListItemText
                    primary={i.title}
                    secondary={[
                      i.project,
                      groupOf(i),
                      i.status === 'Proposed' &&
                        since &&
                        `waiting ${daysSince(since)} days`,
                      other && `on the agenda of "${other.title}"`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                  <ListItemSecondaryAction>
                    <Button
                      size="small"
                      aria-label={`Add: ${i.title}`}
                      disabled={Boolean(other)}
                      onClick={() => setLines(old => [...old, lineOf(i)])}
                    >
                      Add
                    </Button>
                  </ListItemSecondaryAction>
                </ListItem>
              );
            })}
          </List>
          <Typography variant="caption" color="textSecondary">
            {found.length > SHOWN
              ? `${SHOWN} of ${found.length} shown. Search to find the others.`
              : `${found.length} found`}
          </Typography>
        </InfoCard>
        <Box mt={3}>
          <InfoCard title="Add a topic without a document">
            <TextField
              id="session-topic"
              fullWidth
              margin="dense"
              label="Topic"
              value={topic}
              onChange={e => setTopic(e.target.value)}
            />
            <TextField
              id="session-topic-link"
              fullWidth
              margin="dense"
              label="Link (optional)"
              value={topicUrl}
              onChange={e => setTopicUrl(e.target.value)}
            />
            <Button
              variant="outlined"
              disabled={!topic.trim()}
              onClick={addTopic}
            >
              Add topic
            </Button>
          </InfoCard>
        </Box>
      </Grid>
    </Grid>
  );
};

export const SessionEditor = () => {
  const { id } = useParams();
  const api = useApi(designReviewApiRef);
  const { value, loading, error } = useAsync(
    () => Promise.all([api.getItems(), api.getSessions()]),
    [api],
  );
  if (loading) return <Progress />;
  if (error) return <ResponseErrorPanel error={error} />;
  if (!value) return null;
  const [{ items }, { sessions, canManage }] = value;
  const session = sessions.find(s => s.id === id);
  if (id && !session)
    return <EmptyState missing="content" title="No such session" />;
  if (!canManage)
    return (
      <EmptyState
        missing="info"
        title="Only organisers plan sessions"
        description="Ask your Backstage administrator for the permission design-review.session.manage."
      />
    );
  return <Form items={items} sessions={sessions} session={session} />;
};
