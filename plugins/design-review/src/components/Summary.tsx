import ButtonBase from '@material-ui/core/ButtonBase';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import { StatusDot } from './StatusLabel';

const useStyles = makeStyles(theme => ({
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: theme.spacing(1),
    marginBottom: theme.spacing(2),
  },
  tile: {
    display: 'block',
    textAlign: 'left',
    padding: theme.spacing(1.5, 2),
    minWidth: 120,
    borderRadius: theme.shape.borderRadius,
    border: `1px solid ${theme.palette.divider}`,
    background: theme.palette.background.paper,
    '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}` },
  },
  selected: {
    borderColor: theme.palette.primary.main,
    boxShadow: `inset 0 0 0 1px ${theme.palette.primary.main}`,
  },
}));

export const Summary = (props: {
  groups: Array<{ name: string; count: number }>;
  selected?: string;
  onSelect: (name?: string) => void;
}) => {
  const classes = useStyles();
  return (
    <div className={classes.row} role="group" aria-label="Filter by status">
      {props.groups.map(({ name, count }) => {
        const selected = props.selected === name;
        return (
          <ButtonBase
            key={name}
            className={`${classes.tile} ${selected ? classes.selected : ''}`}
            aria-pressed={selected}
            aria-label={`${name}: ${count}`}
            onClick={() => props.onSelect(selected ? undefined : name)}
          >
            <Typography variant="h5" component="div">
              {count}
            </Typography>
            <Typography variant="body2" component="div" noWrap>
              <StatusDot group={name} />
              {name}
            </Typography>
          </ButtonBase>
        );
      })}
    </div>
  );
};
