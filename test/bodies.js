// The bodies the tests run on, and a check for numbers that should be about the same.
import assert from 'node:assert/strict';
import { open, shape } from '../src/node.js';

export const man = open('man'), woman = open('woman'), dog = open('dog');
export const people = [man, woman, shape(man, { proportions: { legs: .7, arms: 1.3, head: 1.5 } }), shape(woman, { proportions: { legs: 1.4 }, shapes: { weight: 1 } })];
export const close = (a, b, limit, why) => assert.ok(Math.abs(a - b) <= limit, `${why}: ${a} and ${b}`);
