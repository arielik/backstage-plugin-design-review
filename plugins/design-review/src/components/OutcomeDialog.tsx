import { useApi } from '@backstage/core-plugin-api';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import MenuItem from '@material-ui/core/MenuItem';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import {
  Result,
  RESULT_STATUS,
  RESULTS,
  SessionEntry,
} from 'backstage-plugin-design-review-common';
import { useState } from 'react';
import { designReviewApiRef } from '../api';
import { RESULT_TEXT } from '../sessions';

function consequence(result: Result, entry: SessionEntry): string {
  if (entry.type === 'topic') return 'A topic has no file, so nothing follows.';
  const status = RESULT_STATUS[result];
  if (status)
    return `This does not change the file. It goes on the follow-up list until the file says ${status}.`;
  return result === 'accepted-with-condition'
    ? 'The document stays Proposed. Write the condition in its `gate`.'
    : 'The document keeps its status.';
}

export const OutcomeDialog = (props: {
  sessionId: string;
  entry: SessionEntry;
  onClose: (saved: boolean) => void;
}) => {
  const { sessionId, entry, onClose } = props;
  const api = useApi(designReviewApiRef);
  const [result, setResult] = useState<Result>('accepted');
  const [decidedBy, setDecidedBy] = useState('');
  const [note, setNote] = useState('');
  const [until, setUntil] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const noteNeeded = !['accepted', 'no-decision'].includes(result);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.recordOutcome(sessionId, entry.id, {
        result,
        decidedBy,
        note,
        ...(result === 'deferred' && { until }),
      });
      onClose(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  return (
    <Dialog open fullWidth maxWidth="sm" onClose={() => onClose(false)}>
      <form onSubmit={save}>
        <DialogTitle>Outcome for "{entry.title}"</DialogTitle>
        <DialogContent>
          <TextField
            id="outcome-result"
            select
            fullWidth
            margin="dense"
            label="Outcome"
            value={result}
            onChange={e => setResult(e.target.value as Result)}
            helperText={consequence(result, entry)}
          >
            {RESULTS.map(r => (
              <MenuItem key={r} value={r}>
                {RESULT_TEXT[r]}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            id="outcome-decided-by"
            fullWidth
            margin="dense"
            label="Decided by"
            value={decidedBy}
            required={result !== 'no-decision'}
            onChange={e => setDecidedBy(e.target.value)}
            helperText="As the approval record must name them. It can be somebody else than you."
          />
          {result === 'deferred' && (
            <TextField
              id="outcome-until"
              fullWidth
              required
              margin="dense"
              label="Waits for"
              value={until}
              onChange={e => setUntil(e.target.value)}
            />
          )}
          <TextField
            id="outcome-note"
            fullWidth
            multiline
            margin="dense"
            label={noteNeeded ? 'Why, or what must change' : 'Note'}
            value={note}
            required={noteNeeded}
            onChange={e => setNote(e.target.value)}
          />
          {entry.outcomes.length > 0 && (
            <Typography variant="body2">
              This entry has an outcome already. The new one counts, and the old
              one stays in the record.
            </Typography>
          )}
          {error && (
            <Typography role="alert" color="error">
              {error}
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => onClose(false)}>Cancel</Button>
          <Button
            type="submit"
            color="primary"
            variant="contained"
            disabled={saving}
          >
            Record
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};
