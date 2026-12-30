import {
  EmptyState,
  InfoCard,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { alertApiRef, useApi } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import Switch from '@material-ui/core/Switch';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import Autocomplete from '@material-ui/lab/Autocomplete';
import {
  repositoryKey,
  Setting,
  SettingChange,
  SettingsResponse,
} from 'backstage-plugin-design-review-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { designReviewApiRef } from '../api';
import { when } from '../sessions';

const EVERYONE = 'everyone';
const NAMES: Record<string, string> = {
  newRepositories: 'Read new repositories',
  notifyProposals: 'New proposals',
  notifySessions: 'Planned sessions',
  notifyOutcomes: 'Recorded outcomes',
  idleAfterDays: 'Idle after days',
};
const shortName = (ref: string) => ref.split('/').pop();
type Save = (key: string, value: unknown) => Promise<void>;

const asText = (value: unknown): string => {
  if (value === null) return 'back to the default';
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (Array.isArray(value)) return value.join(', ') || 'nobody';
  return String(value);
};

/** Says where a value comes from, and offers the way back. */
const Origin = (props: {
  name: string;
  setting: Setting<unknown>;
  onReset: () => void;
}) => {
  const { name, setting, onReset } = props;
  if (setting.locked)
    return (
      <Typography variant="caption" color="textSecondary" component="div">
        Locked in the configuration file
      </Typography>
    );
  if (!setting.changedBy) return null;
  return (
    <Typography variant="caption" color="textSecondary" component="div">
      Changed by {shortName(setting.changedBy)}. Default:{' '}
      {asText(setting.fileValue)}{' '}
      <Button
        size="small"
        onClick={onReset}
        aria-label={`Use the default: ${name}`}
      >
        Use the default
      </Button>
    </Typography>
  );
};

const Recipients = (props: {
  id: string;
  help: string;
  setting: Setting<string[]>;
  options: string[];
  save: Save;
}) => {
  const { id, help, setting, options, save } = props;
  const [draft, setDraft] = useState<string[]>();
  const value = draft ?? setting.value;
  return (
    <Box mb={3}>
      <Autocomplete
        multiple
        id={`settings-${id}`}
        size="small"
        disabled={setting.locked}
        options={[...new Set([EVERYONE, ...options, ...value])]}
        value={value}
        filterSelectedOptions
        onChange={(_, next) =>
          // "everyone" includes all the others.
          setDraft(next.includes(EVERYONE) ? [EVERYONE] : next)
        }
        renderInput={params => (
          <TextField
            {...params}
            variant="outlined"
            label={NAMES[id]}
            InputLabelProps={{ ...params.InputLabelProps, shrink: true }}
            placeholder={value.length ? undefined : 'Nobody'}
            helperText={help}
          />
        )}
      />
      {draft && (
        <Box mt={1}>
          <Button
            size="small"
            variant="contained"
            color="primary"
            onClick={async () => {
              await save(id, draft);
              setDraft(undefined);
            }}
          >
            Save
          </Button>{' '}
          <Button size="small" onClick={() => setDraft(undefined)}>
            Cancel
          </Button>
        </Box>
      )}
      <Origin
        name={NAMES[id]}
        setting={setting}
        onReset={() => {
          setDraft(undefined);
          save(id, null);
        }}
      />
    </Box>
  );
};

const IdleDays = (props: { setting: Setting<number>; save: Save }) => {
  const { setting, save } = props;
  const [draft, setDraft] = useState<string>();
  return (
    <form
      onSubmit={async e => {
        e.preventDefault();
        await save('idleAfterDays', Number(draft));
        setDraft(undefined);
      }}
    >
      <TextField
        id="settings-idle"
        type="number"
        size="small"
        variant="outlined"
        label={NAMES.idleAfterDays}
        disabled={setting.locked}
        value={draft ?? setting.value}
        onChange={e => setDraft(e.target.value)}
        inputProps={{ min: 1, max: 365, required: true }}
        helperText="An open change request without a push for this long is marked idle."
      />
      {draft !== undefined && (
        <Box mt={1}>
          <Button
            type="submit"
            size="small"
            variant="contained"
            color="primary"
          >
            Save
          </Button>
        </Box>
      )}
      <Origin
        name={NAMES.idleAfterDays}
        setting={setting}
        onReset={() => {
          setDraft(undefined);
          save('idleAfterDays', null);
        }}
      />
    </form>
  );
};

type Managed = Extract<SettingsResponse, { canManage: true }>;

const Repositories = (props: { data: Managed; save: Save }) => {
  const { data, save } = props;
  const [search, setSearch] = useState('');
  const { newRepositories } = data.settings;
  const rows = data.repositories.filter(r =>
    r.project.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const on = data.repositories.filter(r => r.value).length;
  return (
    <InfoCard
      title={`Repositories (${on} of ${data.repositories.length} on)`}
      subheader="The documents of a repository that is off leave every list. What past sessions decided stays."
    >
      <FormControlLabel
        control={
          <Switch
            color="primary"
            checked={newRepositories.value}
            disabled={newRepositories.locked}
            onChange={e => save('newRepositories', e.target.checked)}
          />
        }
        label="Read repositories that join the catalog later"
      />
      <Origin
        name={NAMES.newRepositories}
        setting={newRepositories}
        onReset={() => save('newRepositories', null)}
      />
      <Box my={2}>
        <TextField
          id="settings-search"
          size="small"
          variant="outlined"
          label="Search"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </Box>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>On</TableCell>
            <TableCell>Repository</TableCell>
            <TableCell align="right">Documents</TableCell>
            <TableCell>Last read</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(r => (
            <TableRow key={r.repo}>
              <TableCell>
                <Switch
                  size="small"
                  color="primary"
                  checked={r.value}
                  disabled={r.locked}
                  inputProps={{ 'aria-label': `Read ${r.project}` }}
                  onChange={e => save(repositoryKey(r.repo), e.target.checked)}
                />
              </TableCell>
              <TableCell>
                {r.project}
                <Origin
                  name={r.project}
                  setting={r}
                  onReset={() => save(repositoryKey(r.repo), null)}
                />
              </TableCell>
              <TableCell align="right">{r.documents}</TableCell>
              <TableCell>
                {r.lastSuccessAt ? when(r.lastSuccessAt) : 'Never'}
                {r.value && r.error && (
                  <Typography variant="caption" color="error" component="div">
                    {r.error}
                  </Typography>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </InfoCard>
  );
};

const History = ({ history }: { history: SettingChange[] }) => (
  <InfoCard title="History">
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>When</TableCell>
          <TableCell>Who</TableCell>
          <TableCell>Setting</TableCell>
          <TableCell>Changed to</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {history.map(h => (
          <TableRow key={`${h.changedAt} ${h.key}`}>
            <TableCell>{when(h.changedAt)}</TableCell>
            <TableCell>{shortName(h.changedBy)}</TableCell>
            <TableCell>{NAMES[h.key] ?? h.key.replace(/^repo:/, '')}</TableCell>
            <TableCell>{asText(h.value)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </InfoCard>
);

export const SettingsView = () => {
  const api = useApi(designReviewApiRef);
  const catalog = useApi(catalogApiRef);
  const alerts = useApi(alertApiRef);
  const { value, loading, error, retry } = useAsyncRetry(
    () => api.getSettings(),
    [api],
  );
  const people = useAsync(async () => {
    const { items } = await catalog.getEntities({
      filter: { kind: ['Group', 'User'] },
      fields: ['kind', 'metadata.name', 'metadata.namespace'],
    });
    return items
      .map(e =>
        `${e.kind}:${e.metadata.namespace ?? 'default'}/${
          e.metadata.name
        }`.toLowerCase(),
      )
      .sort();
  }, [catalog]);
  if (loading && !value) return <Progress />;
  if (error) return <ResponseErrorPanel error={error} />;
  if (!value) return null;
  if (!value.canManage)
    return (
      <EmptyState
        missing="info"
        title="You may not change the settings"
        description="It needs the permission design-review.settings.manage."
      />
    );

  const save: Save = async (key, next) => {
    try {
      await api.changeSetting(key, next);
    } catch (e) {
      alerts.post({ message: String(e), severity: 'error' });
    }
    retry();
  };
  const recipients = (
    id: 'notifyProposals' | 'notifySessions' | 'notifyOutcomes',
    help: string,
  ) => (
    <Recipients
      id={id}
      help={help}
      setting={value.settings[id]}
      options={people.value ?? []}
      save={save}
    />
  );
  return (
    <>
      <InfoCard
        title="Notifications"
        subheader="Who gets a message in Backstage. It shows the title of the document or session, also to people who may not read it."
      >
        {recipients(
          'notifyProposals',
          'When a document becomes Proposed. Proposals from before you turn this on send nothing.',
        )}
        {recipients('notifySessions', 'When somebody plans a review session.')}
        {recipients(
          'notifyOutcomes',
          'When an outcome is recorded in a session.',
        )}
      </InfoCard>
      <Box mt={3}>
        <InfoCard title="Change requests">
          <IdleDays setting={value.settings.idleAfterDays} save={save} />
        </InfoCard>
      </Box>
      <Box mt={3}>
        <Repositories data={value} save={save} />
      </Box>
      {value.history.length > 0 && (
        <Box mt={3}>
          <History history={value.history} />
        </Box>
      )}
    </>
  );
};
