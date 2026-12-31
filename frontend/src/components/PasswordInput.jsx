import React, { useState } from 'react';
import { IconEye, IconEyeOff } from './Icons';

const PasswordInput = ({ value, onChange, name = 'password', placeholder = 'Enter your password', ...rest }) => {
  const [show, setShow] = useState(false);
  return (
    <div className="password-input-wrapper">
      <input
        type={show ? 'text' : 'password'}
        className="form-input"
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        name={name}
        {...rest}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setShow((s) => !s)}
        tabIndex={-1}
        title={show ? 'Hide password' : 'Show password'}
      >
        {show ? <IconEyeOff width={18} height={18} /> : <IconEye width={18} height={18} />}
      </button>
    </div>
  );
};

export default PasswordInput;