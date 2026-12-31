import React, { useEffect, useRef } from 'react';
import { IconForward, IconCopy, IconPin, IconTrash, IconEdit } from './Icons';

const MessageMenu = ({ mine, isPinned, isRead, isDeleted, onAction, onClose }) => {
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  if (isDeleted) return null;

  return (
    <div className="msg-menu" ref={ref}>
      <button className="msg-menu-item" onClick={() => onAction('forward')}>
        <IconForward width={15} height={15} /> Forward
      </button>
      <button className="msg-menu-item" onClick={() => onAction('copy')}>
        <IconCopy width={15} height={15} /> Copy
      </button>
      <button className="msg-menu-item" onClick={() => onAction('pin')}>
        <IconPin width={15} height={15} /> {isPinned ? 'Unpin' : 'Pin message'}
      </button>

      {/* NEW — Edit (own text messages only) */}
      {mine && !isRead && (
        <button className="msg-menu-item" onClick={() => onAction('edit')}>
          <IconEdit width={15} height={15} /> Edit
        </button>
      )}

      {/* NEW — Delete for me (both sides) */}
      <button className="msg-menu-item danger" onClick={() => onAction('delete_me')}>
        <IconTrash width={15} height={15} /> Delete for me
      </button>

      {/* NEW — Delete for everyone (own messages only) */}
      {mine && (
        <button className="msg-menu-item danger" onClick={() => onAction('delete_all')}>
          <IconTrash width={15} height={15} /> Delete for everyone
        </button>
      )}
    </div>
  );
};

export default MessageMenu;
