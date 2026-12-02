import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hasForeignText, isForeignKey, strictNumberText } from '../src/lib/strict-number.ts';

describe('strict number text', () => {
  it('tells text with letters or inner spaces from plain numbers', () => {
    assert.equal(hasForeignText('12'), false);
    assert.equal(hasForeignText('-4.5'), false);
    assert.equal(hasForeignText(' 12'), true);
    assert.equal(hasForeignText('3em'), true);
    assert.equal(hasForeignText('1 2'), true);
    assert.equal(hasForeignText('abc'), true);
  });

  it('tells keys that type a letter or a space', () => {
    assert.equal(isForeignKey('e'), true);
    assert.equal(isForeignKey('é'), true);
    assert.equal(isForeignKey(' '), true);
    assert.equal(isForeignKey('5'), false);
    assert.equal(isForeignKey('-'), false);
    assert.equal(isForeignKey('Enter'), false);
  });

  it('takes a trailing unit of the field, in any case, with or without a space', () => {
    assert.equal(strictNumberText('10px', 'px'), '10');
    assert.equal(strictNumberText('10 PX', 'px'), '10');
    assert.equal(strictNumberText(' -4.5Px ', 'px'), '-4.5');
    assert.equal(strictNumberText('12', 'px'), '12');
  });

  it('refuses other units, words and a unit alone', () => {
    assert.equal(strictNumberText('3em', 'px'), null);
    assert.equal(strictNumberText('10pt', 'px'), null);
    assert.equal(strictNumberText('abc', 'px'), null);
    assert.equal(strictNumberText('px', 'px'), null);
    assert.equal(strictNumberText('10px', undefined), null);
    assert.equal(strictNumberText('1 2px', 'px'), null);
  });

  it('reads the decimal separator the field writes', () => {
    assert.equal(strictNumberText('2,5px', 'px', ','), '2,5');
    assert.equal(strictNumberText('2,5px', 'px', '.'), null);
  });
});
