import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { Theme, useTheme } from '@material-ui/core/styles';
import { DesignReviewItem, Mark } from 'backstage-plugin-design-review-common';
import { groupOf } from '../filter';

const MARKS: Record<Mark, string> = {
  'not-landed': 'Not landed',
  'acceptance-ready': 'Acceptance ready to land',
  'change-in-review': 'Change in review',
};

/** The word always stands beside the colour, so the colour is never the only sign. */
export const StatusDot = ({ group }: { group: string }) => {
  const { palette } = useTheme<Theme>();
  const colors: Record<string, string> = {
    Proposed: palette.warning.main,
    Draft: palette.info.main,
    Accepted: palette.success.main,
    Rejected: palette.error.main,
  };
  return (
    <Box
      component="span"
      aria-hidden
      display="inline-block"
      width={10}
      height={10}
      mr={1}
      borderRadius="50%"
      bgcolor={colors[group] ?? palette.text.disabled}
    />
  );
};

export const StatusLabel = ({ item }: { item: DesignReviewItem }) => {
  const group = groupOf(item);
  return (
    <Box>
      <Box whiteSpace="nowrap">
        <StatusDot group={group} />
        {group}
      </Box>
      {item.mark && (
        <Typography variant="caption" color="textSecondary" component="div">
          {MARKS[item.mark]}
        </Typography>
      )}
      {item.statusText && (
        <Typography
          variant="caption"
          color="textSecondary"
          component="div"
          title={item.statusText}
          style={{
            maxWidth: 200,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
          noWrap
        >
          Author wrote: {item.statusText}
        </Typography>
      )}
    </Box>
  );
};
