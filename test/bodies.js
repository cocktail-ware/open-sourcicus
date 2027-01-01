// The bodies the tests run on, and a check for numbers that should be about the same.
import assert from 'node:assert/strict';
import { open } from '../src/node.js';

export const man = open('man'), woman = open('woman'), dog = open('dog');
export const close = (a, b, limit, why) => assert.ok(Math.abs(a - b) <= limit, `${why}: ${a} and ${b}`);
