import { iconSvg } from './yavelaArt';

/** His head with the blue star, for the tile in the games hub. */
export function YavelaIcon({ size = 34 }: { size?: number }) {
  return <span role="img" aria-label="ყაველა" style={{ display: 'inline-flex', lineHeight: 0, flexShrink: 0 }} dangerouslySetInnerHTML={{ __html: iconSvg(size) }} />;
}
