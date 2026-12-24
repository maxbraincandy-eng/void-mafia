import { Ring, useOwnerRing } from '@/components/ui/OwnerRing';
import clsx from 'clsx';
import { getFrameById } from '@/constants/cosmetics';
import { FrameArt } from '@/components/newyear/FrameArt';

interface Props {
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isAlive?: boolean;
  isHost?: boolean;
  src?: string;
  frame?: string | null;
  className?: string;
  pid?: string | null;
}

const sizeMap = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-16 h-16 text-xl',
};

const framePadding = {
  sm: 'p-[2px]',
  md: 'p-[2px]',
  lg: 'p-[2.5px]',
  xl: 'p-[3px]',
};

export function Avatar({ name, size = 'md', isAlive = true, isHost = false, src, frame, className, pid }: Props) {
  const ring = useOwnerRing(pid, src);
  const initials = name
    .trim()
    .split(/\s+/)
    .map(w => w[0]?.toUpperCase() ?? '')
    .slice(0, 2)
    .join('');

  const frameDef = getFrameById(frame ?? null);

  return (
    <div className={clsx('relative flex-shrink-0', className)}>
      {frameDef ? (
        <div
          className={clsx('rounded-full', framePadding[size], sizeMap[size])}
          style={{
            background: `linear-gradient(135deg, ${frameDef.colors[0]}, ${frameDef.colors[1]})`,
            boxShadow: `0 0 8px ${frameDef.glow}`,
          }}
        >
          <div
            className={clsx(
              'w-full h-full rounded-full flex items-center justify-center font-display font-bold overflow-hidden',
              'transition-all duration-300',
              isAlive
                ? 'bg-gradient-to-br from-neon-purple/30 to-neon-cyan/20 text-neon-cyan'
                : 'bg-white/5 text-white/30 grayscale',
            )}
          >
            {src
              ? <img src={src} alt={name} className="w-full h-full object-cover rounded-full" />
              : (initials || '?')
            }
          </div>
          {frameDef.art && <FrameArt size={{ sm: 32, md: 40, lg: 48, xl: 64 }[size]} />}
          {frameDef.badge && (
            <span aria-hidden className="absolute -top-1 -right-1 leading-none"
              style={{ fontSize: size === 'xl' ? 16 : 11, filter: `drop-shadow(0 0 4px ${frameDef.glow})` }}>
              {frameDef.badge}
            </span>
          )}
        </div>
      ) : (
        <div
          className={clsx(
            'rounded-full flex items-center justify-center font-display font-bold overflow-hidden',
            'transition-all duration-300',
            sizeMap[size],
            isAlive
              ? 'bg-gradient-to-br from-neon-purple/30 to-neon-cyan/20 border border-neon-cyan/30 text-neon-cyan'
              : 'bg-white/5 border border-white/10 text-white/30 grayscale',
          )}
        >
          {src
            ? <img src={src} alt={name} className="w-full h-full object-cover rounded-full" />
            : (initials || '?')
          }
        </div>
      )}
      {ring && <Ring colour={ring} />}
      {isHost && (
        <span className="absolute -top-1 -right-1 text-xs">👑</span>
      )}
      {!isAlive && (
        <span className="absolute inset-0 flex items-center justify-center text-xs">💀</span>
      )}
    </div>
  );
}
