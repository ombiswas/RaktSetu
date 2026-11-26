# 1. Selection of MongoDB 2dsphere over PostgreSQL/PostGIS

Date: 2026-11-26  
Status: Accepted

## Context
RaktSetu is an emergency voluntary blood-donor matching platform. The core persistence requirements include:
1. Storing semi-structured documents with embedded histories (e.g., donor donation records, revealed contacts, multi-channel notification audit trails).
2. Performing radial geospatial candidate discovery around transfusion facilities (e.g., finding compatible voluntary donors within 5 km, expanding to 10 km and 20 km).
3. Operating within 100% free-tier resource limits (MongoDB Atlas M0 Shared Cluster vs. limited free PostgreSQL add-ons).

## Decision
We chose **MongoDB 7.0** using native **`2dsphere` geospatial indexing** over PostgreSQL with PostGIS.
- Donor and hospital locations are modeled as standard GeoJSON `Point` coordinates (`[longitude, latitude]`).
- Proximity queries execute via `$near` / `$geoWithin` spherical geometry operators.
- Atomic document operations (`$inc`, `$push`, `findOneAndUpdate`) allow single-document race-condition-free reservations when donors accept emergency requests without distributed transaction locks.

## Consequences
### Positive
- Embedded subdocuments (donation records, contact reveal lists) avoid multi-table joins during time-critical emergency lookups.
- Native M0 cluster on MongoDB Atlas offers 512 MB free storage with replica-set failover and automated monitoring forever.
- Direct integration with Mongoose 8 schema definitions, validators, and indexing hooks.

### Negative / Trade-offs
- Lack of complex relational joins: mitigated by enforcing modular boundaries where domain operations interact within cohesive aggregate roots.
- Geodetic calculations in MongoDB 2dsphere assume WGS84 datum which is suitable for city-level emergency dispatch (0.1–50 km radius) but does not support advanced vector network topology analysis. Road travel durations are delegated to OpenRouteService when needed.
