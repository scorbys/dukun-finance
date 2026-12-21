import test from 'node:test';
import assert from 'node:assert/strict';
import {canWrite,mutatingMethod} from '../lib/access.js';
test('hanya alamat loopback yang boleh menulis',()=>{for(const ip of ['127.0.0.1','::1','::ffff:127.0.0.1']) assert.equal(canWrite(ip),true);for(const ip of ['192.168.0.120','::ffff:192.168.0.120','10.0.0.5',undefined]) assert.equal(canWrite(ip),false)});
test('semua metode selain baca memerlukan izin',()=>{for(const x of ['POST','PUT','PATCH','DELETE']) assert.equal(mutatingMethod(x),true);for(const x of ['GET','HEAD','OPTIONS']) assert.equal(mutatingMethod(x),false)});
