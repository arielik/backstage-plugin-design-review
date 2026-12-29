import {
  InfoCard,
  Link,
  MarkdownContent,
  Progress,
  ResponseErrorPanel,
  StructuredMetadataTable,
} from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import Box from '@material-ui/core/Box';
import Grid from '@material-ui/core/Grid';
import Typography from '@material-ui/core/Typography';
import { useSearchParams } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { designReviewApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { findSuccessor } from '../successor';
import { StatusLabel } from './StatusLabel';

export const withoutFrontMatter = (text: string) =>
  text.replace(/\r\n/g, '\n').replace(/^\s*---\n[\s\S]*?\n---(?:\n|$)/, '');

/** Links in a document are relative to the file, not to this page. */
export function resolveLink(href: string, fileUrl: string): string {
  if (href.startsWith('#')) return href;
  try {
    const { protocol, href: full } = new URL(href, fileUrl);
    return ['http:', 'https:', 'mailto:'].includes(protocol) ? full : '';
  } catch {
    return '';
  }
}

export const DocumentView = () => {
  const api = useApi(designReviewApiRef);
  const root = useRouteRef(rootRouteRef)();
  const [params] = useSearchParams();
  const id = params.get('id') ?? '';
  const { value, loading, error } = useAsync(
    () => api.getContent(id),
    [api, id],
  );
  // Only a replaced document needs the list, to link to its successor. Without it the name stays text.
  const replaced = Boolean(value?.item.supersededBy?.length);
  const { value: list } = useAsync(
    async () => (replaced ? api.getItems() : undefined),
    [api, replaced],
  );
  const back = <Link to={root}>All documents</Link>;
  if (loading) return <Progress />;
  if (error || !value)
    return (
      <>
        <Box mb={2}>{back}</Box>
        <ResponseErrorPanel error={error ?? new Error('No answer')} />
      </>
    );

  const { item, content } = value;
  const facts: Record<string, unknown> = {
    Status: <StatusLabel item={item} />,
    ...(item.documentClass && { Class: item.documentClass }),
    ...(item.date && { Date: item.date }),
    ...(item.revision && { Revision: String(item.revision) }),
    ...(item.lastChange && {
      'Last change': [item.lastChange.date, item.lastChange.text]
        .filter(Boolean)
        .join(': '),
    }),
    ...(item.gate && { 'Waits for': item.gate }),
    ...(item.deferredUntil && { 'Deferred until': item.deferredUntil }),
    ...(item.supersededBy && {
      'Replaced by': (
        <>
          {item.supersededBy.map(name => {
            const to = findSuccessor(name, item, list?.items ?? []);
            return (
              <div key={name}>
                {to ? (
                  <Link to={`${root}/document?id=${encodeURIComponent(to.id)}`}>
                    {to.title}
                  </Link>
                ) : (
                  name
                )}
              </div>
            );
          })}
        </>
      ),
    }),
    ...(item.approval && {
      'Accepted by': [
        item.approval.byOwner ? 'Owner' : item.approval.by,
        item.approval.validation &&
          !item.approval.byOwner &&
          `owner check: ${item.approval.validation}`,
      ]
        .filter(Boolean)
        .join('; '),
    }),
    ...(item.entityRef && {
      Component: <EntityRefLink entityRef={item.entityRef} />,
    }),
    ...(item.owner && { Owner: <EntityRefLink entityRef={item.owner} /> }),
    ...(item.requests.length && {
      'Open changes': (
        <>
          {item.requests.map(r => (
            <div key={r.key}>
              <Link to={r.url}>
                {r.label} {r.title}
              </Link>
              {r.idle && ' (idle)'}
            </div>
          ))}
        </>
      ),
    }),
    File: <Link to={item.url}>{item.path}</Link>,
  };

  return (
    <>
      <Box mb={2}>{back}</Box>
      <Grid container spacing={3}>
        <Grid item xs={12} md={4} style={{ order: 1 }}>
          <InfoCard title="About this document">
            <StructuredMetadataTable metadata={facts} />
            {item.warnings.map(w => (
              <Box mt={1} key={w}>
                <Typography variant="body2" color="error">
                  {w}
                </Typography>
              </Box>
            ))}
          </InfoCard>
        </Grid>
        <Grid item xs={12} md={8}>
          <InfoCard>
            <MarkdownContent
              content={withoutFrontMatter(content)}
              transformLinkUri={href => resolveLink(href, item.url)}
              transformImageUri={src => resolveLink(src, item.url)}
            />
          </InfoCard>
        </Grid>
      </Grid>
    </>
  );
};
