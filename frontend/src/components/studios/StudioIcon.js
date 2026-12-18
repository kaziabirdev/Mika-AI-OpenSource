import React from 'react';
import {
  Network,
  Database,
  FileText,
  Globe,
  Headphones,
  Film,
  Presentation,
  Clapperboard,
  FileAudio,
  Terminal,
  Swords,
  Layers3,
  Workflow,
  GitBranch,
  ScanEye,
  Plug,
  Volume2
} from 'lucide-react';

const ICON_MAP = {
  Network,
  Database,
  FileText,
  Globe,
  Headphones,
  Film,
  Presentation,
  Clapperboard,
  FileAudio,
  Terminal,
  Swords,
  Layers3,
  Workflow,
  GitBranch,
  ScanEye,
  Plug,
  Volume2
};

export default function StudioIcon({ name, size = 16, className = '' }) {
  const IconComp = ICON_MAP[name] || Terminal;
  return <IconComp size={size} className={className} />;
}
