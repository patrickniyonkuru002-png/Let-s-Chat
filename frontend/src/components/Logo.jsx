import React, { useState } from 'react';

const Logo = ({ size = 40, radius = 12 }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div style={{ width: size, height: size, borderRadius: radius, background: 'linear-gradient(135deg, #4F46E5, #9333EA, #EC4899)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontWeight: 800, fontSize: size * 0.5 }}>
        L
      </div>
    );
  }

  return (
    <div style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <img src="/favicon.png" alt="" onError={() => setFailed(true)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
    </div>
  );
};

export default Logo;