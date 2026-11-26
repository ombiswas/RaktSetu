export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'RaktSetu Emergency Blood-Donor Matching API',
    version: '0.1.0',
    description:
      'Backend REST API for RaktSetu, an emergency voluntary blood-donor matching platform. Features geo-spatial adaptive radius expansion, ML-calibrated response prediction, and strict medical compatibility constraints.',
    contact: {
      name: 'RaktSetu Core Engineering',
      email: 'engineering@raktsetu.org',
    },
  },
  servers: [
    {
      url: 'http://localhost:5000',
      description: 'Local development server',
    },
    {
      url: 'https://raktsetu-server.onrender.com',
      description: 'Production Free-Tier Web Service (Render)',
    },
  ],
  tags: [
    { name: 'System', description: 'Health and readiness probes' },
    { name: 'Auth', description: 'Authentication, session refresh, and password recovery' },
    { name: 'Admin', description: 'Organisation verification and administrative controls' },
    { name: 'Donors', description: 'Donor registration, profile, and availability' },
    { name: 'Hospitals', description: 'Hospital onboarding and profile management' },
    { name: 'Blood Requests', description: 'Emergency blood requisition lifecycle and matching' },
    { name: 'Notifications', description: 'Multi-channel donor dispatch, inbox, and response' },
    { name: 'Inventory', description: 'Blood component ledger and real-time inventory' },
    { name: 'Analytics', description: 'Operational telemetry and dispatch KPIs' },
    { name: 'Forecasting', description: '7-day hospital demand projection' },
    { name: 'Experiments', description: 'Simulation engine and strategy sensitivity evaluation' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Service liveness probe',
        responses: {
          '200': {
            description: 'Server is healthy and accepting requests',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'ok' },
                    timestamp: { type: 'string', format: 'date-time' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/ready': {
      get: {
        tags: ['System'],
        summary: 'Service readiness probe (MongoDB connection verification)',
        responses: {
          '200': {
            description: 'Server is connected to database and ready',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'ready' },
                    mongo: { type: 'string', example: 'connected' },
                  },
                },
              },
            },
          },
          '503': {
            description: 'Database disconnected',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'not_ready' },
                    mongo: { type: 'string', example: 'disconnected' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new donor or healthcare organisation',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password', 'role'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', minLength: 8 },
                  role: { type: 'string', enum: ['donor', 'hospital', 'bloodbank'] },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Account successfully registered',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    user: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        email: { type: 'string' },
                        role: { type: 'string' },
                        status: { type: 'string', enum: ['active', 'pending'] },
                      },
                    },
                    accessToken: { type: 'string' },
                  },
                },
              },
            },
          },
          '400': { description: 'Validation failed' },
          '409': { description: 'Email already registered' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate with email and password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Authentication successful',
            headers: {
              'Set-Cookie': {
                description: 'httpOnly rotated refresh token cookie',
                schema: { type: 'string' },
              },
            },
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    user: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        email: { type: 'string' },
                        role: { type: 'string' },
                        status: { type: 'string' },
                      },
                    },
                    accessToken: { type: 'string' },
                  },
                },
              },
            },
          },
          '401': { description: 'Invalid credentials' },
        },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate refresh token and issue new access token',
        responses: {
          '200': {
            description: 'Tokens refreshed',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    accessToken: { type: 'string' },
                  },
                },
              },
            },
          },
          '401': { description: 'Invalid or revoked refresh token' },
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke refresh token and clear authentication cookie',
        responses: {
          '200': { description: 'Logged out successfully' },
        },
      },
    },
    '/api/blood-requests': {
      post: {
        tags: ['Blood Requests'],
        summary: 'Create emergency blood request and initiate matching workflow',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'Idempotency-Key',
            in: 'header',
            required: true,
            schema: { type: 'string' },
            description: 'Client UUID preventing duplicate dispatches on retry',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['bloodGroup', 'component', 'unitsNeeded', 'urgency', 'neededBy', 'location'],
                properties: {
                  bloodGroup: { type: 'string', enum: ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'] },
                  component: { type: 'string', enum: ['whole_blood', 'prbc'] },
                  unitsNeeded: { type: 'integer', minimum: 1 },
                  urgency: { type: 'string', enum: ['critical', 'urgent', 'standard'] },
                  neededBy: { type: 'string', format: 'date-time' },
                  location: {
                    type: 'object',
                    required: ['latitude', 'longitude'],
                    properties: {
                      latitude: { type: 'number' },
                      longitude: { type: 'number' },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Request created and matching triggered' },
          '400': { description: 'Validation failed' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (hospital role required)' },
        },
      },
      get: {
        tags: ['Blood Requests'],
        summary: 'List blood requests for the authenticated hospital',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: 50 } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
        ],
        responses: {
          '200': { description: 'Paginated list of blood requests' },
        },
      },
    },
    '/api/blood-requests/{id}': {
      get: {
        tags: ['Blood Requests'],
        summary: 'Get details of a specific blood request',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Blood request detail' },
          '404': { description: 'Request not found' },
        },
      },
      patch: {
        tags: ['Blood Requests'],
        summary: 'Cancel an active blood request',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Request cancelled' },
          '400': { description: 'Cannot cancel fulfilled or already cancelled request' },
        },
      },
    },
    '/api/blood-requests/{id}/revealed-contacts': {
      get: {
        tags: ['Blood Requests'],
        summary: 'Retrieve contact details of donors who accepted this request (strictly audited)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': {
            description: 'List of accepted donors with contact details',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      donorId: { type: 'string' },
                      fullName: { type: 'string' },
                      phone: { type: 'string' },
                      bloodGroup: { type: 'string' },
                      acceptedAt: { type: 'string', format: 'date-time' },
                    },
                  },
                },
              },
            },
          },
          '403': { description: 'Forbidden (request ownership verification)' },
        },
      },
    },
    '/api/notifications/inbox': {
      get: {
        tags: ['Notifications'],
        summary: 'Retrieve pending and past emergency notifications for authenticated donor',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'List of dispatch notifications' },
        },
      },
    },
    '/api/notifications/{id}/respond': {
      post: {
        tags: ['Notifications'],
        summary: 'Respond (accept or decline) to an emergency blood dispatch notification',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['response'],
                properties: {
                  response: { type: 'string', enum: ['accepted', 'declined'] },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Response recorded successfully' },
          '409': { description: 'Request capacity reached or already responded' },
          '410': { description: 'Notification expired' },
        },
      },
    },
    '/api/inventory': {
      get: {
        tags: ['Inventory'],
        summary: 'Get current blood stock levels for authenticated facility',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Aggregated stock levels by blood group and component' },
        },
      },
      post: {
        tags: ['Inventory'],
        summary: 'Record an inventory movement (receipt, disbursement, discard)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['bloodGroup', 'component', 'movementType', 'units'],
                properties: {
                  bloodGroup: { type: 'string', enum: ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'] },
                  component: { type: 'string', enum: ['whole_blood', 'prbc', 'platelets', 'ffp'] },
                  movementType: { type: 'string', enum: ['receipt', 'disbursement', 'discard'] },
                  units: { type: 'integer', minimum: 1 },
                  batchNumber: { type: 'string' },
                  notes: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Movement recorded and stock updated' },
          '400': { description: 'Insufficient stock or validation failure' },
        },
      },
    },
    '/api/forecasting/demand': {
      get: {
        tags: ['Forecasting'],
        summary: 'Get 7-day projected blood demand by blood group',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Daily predicted units with lower and upper bounds' },
        },
      },
    },
    '/api/experiments/simulate': {
      post: {
        tags: ['Experiments'],
        summary: 'Run synthetic donor matching simulation comparing strategies',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  numDonors: { type: 'integer', default: 200 },
                  numHospitals: { type: 'integer', default: 4 },
                  numRequests: { type: 'integer', default: 25 },
                  seed: { type: 'integer', default: 42 },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Simulation summary with bootstrap confidence intervals' },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'refreshToken',
      },
    },
  },
};
