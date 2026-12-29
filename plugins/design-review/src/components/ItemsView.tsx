import {
  EmptyState,
  Link,
  Progress,
  ResponseErrorPanel,
  Table,
  TableColumn,
  WarningPanel,
} from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import Box from '@material-ui/core/Box';
import MenuItem from '@material-ui/core/MenuItem';
import TextField from '@material-ui/core/TextField';
import Tooltip from '@material-ui/core/Tooltip';
import Typography from '@material-ui/core/Typography';
import WarningIcon from '@material-ui/icons/ReportProblemOutlined';
import {
  DesignReviewItem,
  ItemsResponse,
} from 'backstage-plugin-design-review-common';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { designReviewApiRef } from '../api';
import {
  applyFilters,
  countGroups,
  daysSince,
  Filters,
  FILTERS,
  sortItems,
  waitingSince,
} from '../filter';
import { rootRouteRef } from '../routes';
import { StatusLabel } from './StatusLabel';
import { Summary } from './Summary';

const HOUR = 3_600_000;
const pending = (i: DesignReviewItem) =>
  i.status === 'Proposed' || i.status === 'Draft';

const Caption = ({ children }: { children: React.ReactNode }) => (
  <Typography variant="caption" color="textSecondary" component="div">
    {children}
  </Typography>
);

/** Three lines at most. The document view and the tooltip show the rest. */
const Clamped = ({ text }: { text: string }) => (
  <Typography
    variant="body2"
    title={text}
    style={{
      display: '-webkit-box',
      WebkitBoxOrient: 'vertical',
      WebkitLineClamp: 3,
      overflow: 'hidden',
    }}
  >
    {text}
  </Typography>
);

function columns(root: string): TableColumn<DesignReviewItem>[] {
  return [
    {
      title: 'Document',
      cellStyle: { width: '40%', minWidth: 320 },
      headerStyle: { width: '40%' },
      render: i => (
        <>
          <Link to={`${root}/document?id=${encodeURIComponent(i.id)}`}>
            {i.title}
          </Link>
          <Caption>
            {i.path}
            {i.revision && ` · revision ${i.revision}`}
          </Caption>
        </>
      ),
    },
    { title: 'Status', render: i => <StatusLabel item={i} /> },
    {
      title: 'Component',
      render: i =>
        i.entityRef ? <EntityRefLink entityRef={i.entityRef} /> : i.project,
    },
    {
      title: 'Date',
      render: i => {
        const since = pending(i) && waitingSince(i);
        return (
          <>
            <Box whiteSpace="nowrap">{i.date ?? ''}</Box>
            {since && (
              <Caption>
                <span style={{ whiteSpace: 'nowrap' }}>
                  waiting {daysSince(since)} days
                </span>
              </Caption>
            )}
          </>
        );
      },
    },
    {
      title: 'Waits for, accepted by, or replaced by',
      cellStyle: { width: '26%', minWidth: 200 },
      headerStyle: { width: '26%' },
      render: i => {
        if (pending(i))
          return i.gate ? (
            <Clamped text={i.gate} />
          ) : (
            <Caption>No condition named</Caption>
          );
        if (i.status === 'Deferred' && i.deferredUntil)
          return <Clamped text={i.deferredUntil} />;
        if (i.supersededBy) return <Clamped text={i.supersededBy.join(', ')} />;
        if (!i.approval) return null;
        const { by, byOwner, validation } = i.approval;
        return (
          <>
            {byOwner ? 'Owner' : by}
            {!byOwner && validation && (
              <Caption>owner check: {validation}</Caption>
            )}
          </>
        );
      },
    },
    {
      title: 'Open changes',
      render: i =>
        i.requests.map(r => (
          <div key={r.key}>
            <Link to={r.url}>{r.label}</Link>
            {r.draft && ' draft'}
            {r.idle && ' idle'}
          </div>
        )),
    },
    {
      title: '',
      render: i =>
        i.warnings.length > 0 && (
          <Tooltip title={i.warnings.join(' ')}>
            <WarningIcon
              fontSize="small"
              color="action"
              aria-label={i.warnings.join(' ')}
            />
          </Tooltip>
        ),
    },
  ];
}

const Select = (props: {
  label: string;
  value?: string;
  options: Array<[string, string]>;
  onChange: (value: string) => void;
}) => (
  <TextField
    id={`design-review-${props.label.toLowerCase().replace(/ /g, '-')}`}
    select
    size="small"
    variant="outlined"
    label={props.label}
    value={props.value ?? ''}
    onChange={e => props.onChange(e.target.value)}
    style={{ minWidth: 170 }}
    InputLabelProps={{ shrink: true }}
    SelectProps={{ displayEmpty: true }}
  >
    <MenuItem value="">All</MenuItem>
    {props.options.map(([value, text]) => (
      <MenuItem key={value} value={value}>
        {text}
      </MenuItem>
    ))}
  </TextField>
);

/** Says when the list is not complete, instead of leaving gaps without a word. */
const Problems = ({ data }: { data: ItemsResponse }) => {
  const old = (at?: string) => !at || Date.now() - Date.parse(at) > HOUR;
  const when = (at?: string) =>
    at ? `last read ${new Date(at).toLocaleString()}` : 'never read';
  const lines = [
    ...data.sources
      .filter(s => s.error || old(s.lastSuccessAt))
      .map(
        s =>
          `${s.project}: ${s.error ?? 'old data'} (${when(s.lastSuccessAt)})`,
      ),
    ...data.changeRequests.errors.map(e => `Open changes: ${e}`),
    ...(data.changeRequests.available && old(data.changeRequests.lastSuccessAt)
      ? [`Open changes: ${when(data.changeRequests.lastSuccessAt)}`]
      : []),
  ];
  if (!lines.length) return null;
  return (
    <Box mb={2}>
      <WarningPanel
        severity="warning"
        title={`Part of this list may be out of date (${lines.length})`}
      >
        {lines.map(l => (
          <Typography key={l} variant="body2">
            {l}
          </Typography>
        ))}
      </WarningPanel>
    </Box>
  );
};

export const ItemsView = () => {
  const api = useApi(designReviewApiRef);
  const root = useRouteRef(rootRouteRef)();
  const { value: data, loading, error } = useAsync(() => api.getItems(), [api]);
  const [params, setParams] = useSearchParams();

  const filters: Filters = Object.fromEntries(
    FILTERS.map(k => [k, params.get(k) ?? undefined]),
  );
  const set = (key: keyof Filters, value?: string) =>
    setParams(
      previous => {
        const next = new URLSearchParams(previous);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const tableColumns = useMemo(() => columns(root), [root]);
  if (loading) return <Progress />;
  if (error) return <ResponseErrorPanel error={error} />;
  if (!data) return null;
  if (!data.items.length)
    return (
      <>
        <Problems data={data} />
        <EmptyState
          missing="content"
          title="No documents yet"
          description="The plugin reads the repositories in the catalog. The first read starts shortly after Backstage does."
        />
      </>
    );

  const rows = sortItems(applyFilters(data.items, filters));
  const components = [
    ...new Map(
      data.items
        .filter(i => i.entityRef)
        .map((i): [string, string] => [
          i.entityRef!,
          i.entityRef!.split('/').pop()!,
        ]),
    ),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const skipped = data.sources.reduce((n, s) => n + s.skippedFiles, 0);
  const select = (key: keyof Filters) => (value: string) => set(key, value);

  return (
    <>
      <Problems data={data} />
      <Summary
        groups={countGroups(data.items, filters)}
        selected={filters.status}
        onSelect={name => set('status', name)}
      />
      <Box display="flex" flexWrap="wrap" mb={2} style={{ gap: 12 }}>
        <TextField
          id="design-review-search"
          size="small"
          variant="outlined"
          label="Search"
          value={filters.q ?? ''}
          onChange={e => set('q', e.target.value)}
          InputLabelProps={{ shrink: true }}
        />
        <Select
          label="Kind"
          value={filters.kind}
          onChange={select('kind')}
          options={data.kinds.map(k => [k.id, k.title])}
        />
        <Select
          label="Component"
          value={filters.component}
          onChange={select('component')}
          options={components}
        />
        {data.changeRequests.available && (
          <Select
            label="Landed"
            value={filters.landed}
            onChange={select('landed')}
            options={[
              ['yes', 'Landed'],
              ['no', 'Not landed'],
              ['review', 'With open changes'],
            ]}
          />
        )}
        <Select
          label="Accepted by"
          value={filters.accepted}
          onChange={select('accepted')}
          options={[
            ['owner', 'Owner'],
            ['other', 'Someone else'],
            ['other-open', 'Someone else, owner check open'],
            ['unknown', 'No record found'],
          ]}
        />
      </Box>
      <Table<DesignReviewItem>
        title={rows.length === 1 ? '1 document' : `${rows.length} documents`}
        data={rows}
        columns={tableColumns}
        options={{
          search: false,
          sorting: false,
          draggable: false,
          padding: 'dense',
          tableLayout: 'auto',
          pageSize: 25,
          pageSizeOptions: [25, 50, 100],
          emptyRowsWhenPaging: false,
        }}
      />
      <Box mt={1}>
        <Caption>
          {data.sources.length} repositories read. {skipped} files left out,
          such as archives, indexes and templates.
          {!data.changeRequests.available &&
            ' Open change requests are not read, because no module for a git host is installed.'}
        </Caption>
      </Box>
    </>
  );
};
