// Plays a chapter: first-person control where the node is playable, cinematic cutscenes everywhere else.
import type { Chapter, SaveState } from '../../engine/types';
import { CinematicReader } from './CinematicReader';
import { FirstPerson } from './FirstPerson';
import type { Play } from '../App';

export function ChapterPlayer(props: { play: Play; chapter: Chapter; onSave: (s: SaveState) => Promise<void>; onLeave: () => void }) {
  const node = props.play.save.node ? props.chapter.nodes[props.play.save.node] : null;
  if (node?.play) return <FirstPerson key={node.id} {...props} node={node} />;
  return <CinematicReader {...props} />;
}
