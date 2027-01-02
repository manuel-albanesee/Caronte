'use strict';
module.exports = e => !e.suspended && e.consumed + e.reserved + e.quota <= e.limit;
