/**
 * UI kit entry. `import { Button, BottomSheet, Icon } from '@/components/ui/kit'`.
 * Docs: docs/ui-polish.md. Tokens: styles/uiTokens.ts (+ design/tokens.ts). CSS: styles/kit.css (loaded by shared.ts).
 */
export { Icon, ICON_NAMES, type IconName } from './icons';
export { Button, IconButton, type ButtonProps, type IconButtonProps } from './Button';
export { Card, Chip, FilterChips, Badge, StatusPill, RoomRow } from './Surface';
export { Modal, BottomSheet } from './Overlay';
export { TopBar, SegmentedControl, Toggle, NumberStepper, Field, Input, CodeInput, type InputProps } from './Controls';
export { Skeleton, SkeletonRow, EmptyState, ErrorState, Toast, ProgressBar, Avatar } from './Feedback';
export { usePresence, useOverlay, useVisualViewportHeight } from './hooks';
export { accentVars } from './shared';
