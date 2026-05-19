import { useEffect, useRef, useState } from 'react';
import { splitPlate } from '../utils';

interface PlatePreviewProps {
  plateNumber?: string;
  plateImage?: 'plate0.png' | 'plate1.png';
  className?: string;
}

export function PlatePreview({
  plateNumber = '',
  plateImage = 'plate0.png',
  className,
}: PlatePreviewProps) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const { left, right } = splitPlate(plateNumber);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;

    const resizeObserver = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width || 500;
      setScale(width / 500);
    });

    resizeObserver.observe(shell);
    return () => resizeObserver.disconnect();
  }, []);

  return (
    <div
      className={['plate-shell', className].filter(Boolean).join(' ')}
      ref={shellRef}
      style={{ height: `${235 * scale}px` }}
    >
      <div
        className="plate-canvas"
        style={{ transform: `scale(${scale})` }}
      >
        <div
          className="plate-surface"
          style={{ backgroundImage: `url(/assets/${plateImage})` }}
        >
          <div className="plate-number-container">
            <div className="plate-number">
              {left.split('').map((char, index) => (
                <span className="plate-char" key={index}>
                  {char}
                </span>
              ))}
            </div>
            <div className="plate-icon-gap" />
            <div className="plate-number">
              {right.split('').map((char, index) => (
                <span className="plate-char" key={index}>
                  {char}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
