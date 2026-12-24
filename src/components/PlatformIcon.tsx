import React from 'react';
import { Laptop, Monitor, Smartphone } from 'lucide-react';
import type { DevicePlatform } from '../types';

interface PlatformIconProps {
  platform: DevicePlatform;
  className?: string;
}

export const PlatformIcon: React.FC<PlatformIconProps> = ({ platform, className = 'h-4 w-4' }) => {
  switch (platform) {
    case 'android':
    case 'ios':
      return <Smartphone className={className} />;
    case 'windows':
      return <Monitor className={className} />;
    case 'macos':
    case 'linux':
    default:
      return <Laptop className={className} />;
  }
};
