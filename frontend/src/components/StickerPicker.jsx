import React, { useEffect, useRef, useState } from 'react';

const STICKER_GROUPS = {
  'Reactions': ['👍','👎','❤️','😂','😮','😢','😡','🎉','🔥','👏','🙌','🤝'],
  'Animals': ['🐶','🐱','🐼','🦊','🐻','🐨','🦁','🐸','🐵','🦄','🐝','🐧'],
  'Food': ['🍕','🍔','🍟','🌮','🍩','🍪','🍫','🍿','🥑','🍉','🍓','☕'],
  'Party': ['🥳','🎊','🎈','🎂','🍾','🎁','🎇','✨','💫','🌟','⭐','💯'],
  'Faces': ['😎','🤩','🥺','😭','🤔','😏','😴','🤗','🤔','😇','🙃','😜'],
};

const StickerPicker = ({ onSelect, onClose }) => {
  const [tab, setTab] = useState('Reactions');
  const ref = useRef(null);

  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [onClose]);

  return (
    <div className="sticker-picker" ref={ref}>
      <div className="sticker-tabs">
        {Object.keys(STICKER_GROUPS).map((t) => (
          <button key={t} className={`sticker-tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      <div className="sticker-grid">
        {STICKER_GROUPS[tab].map((s, i) => (
          <button key={i} className="sticker-btn" onClick={() => onSelect(s)}>{s}</button>
        ))}
      </div>
    </div>
  );
};

export default StickerPicker;