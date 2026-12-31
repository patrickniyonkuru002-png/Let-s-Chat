import React, { useState } from 'react';
import { mediaUrl } from '../services/api';

const ImageMessage = ({ url, mime, mine }) => {
  const [expanded, setExpanded] = useState(false);
  const full = mediaUrl(url);
  const isVideo = (mime || '').startsWith('video/');

  return (
    <>
      <div className={`media-message ${mine ? 'mine' : ''}`}>
        {isVideo ? (
          <video src={full} className="media-video" controls playsInline preload="none" />
        ) : (
          <img src={full} alt="attachment" className="media-image" loading="lazy" decoding="async" onClick={() => setExpanded(true)} />
        )}
      </div>
      {expanded && !isVideo && (
        <div className="media-lightbox" onClick={() => setExpanded(false)}>
          <img src={full} alt="expanded" className="media-lightbox-img" decoding="async" />
        </div>
      )}
    </>
  );
};

export default ImageMessage;
