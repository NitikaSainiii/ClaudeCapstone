export const CLIENT_SCRIPT_PATH = '/assets/client.js';

export const CLIENT_SCRIPT: string = String.raw`(function () {
  'use strict';

  var RECEIPT_URL = /^\/receipts\/ORD-[0-9]{4,12}$/;
  var RECEIPT_PREFIX = '/receipts/';
  var FAILED_TEXT = 'The request failed.';
  var NETWORK_TEXT = 'The request could not be sent.';
  var ORDER_TEXT = 'Order placed.';
  var RATING_TEXT = 'Rating saved.';

  var status = document.getElementById('status');

  function show(text) {
    if (status) {
      status.textContent = text;
    }
  }

  function failureText(data) {
    if (data && data.error && typeof data.error.message === 'string') {
      return data.error.message;
    }
    return FAILED_TEXT;
  }

  function readJson(response) {
    return response.json().then(
      function (data) {
        return { ok: response.ok, data: data };
      },
      function () {
        return { ok: response.ok, data: null };
      }
    );
  }

  function send(url, payload, onSuccess) {
    var request;
    try {
      request = fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch (error) {
      show(NETWORK_TEXT);
      return;
    }
    request
      .then(readJson)
      .then(function (result) {
        if (result.ok) {
          onSuccess(result.data);
        } else {
          show(failureText(result.data));
        }
      })
      .catch(function () {
        show(NETWORK_TEXT);
      });
  }

  function fieldValue(form, name) {
    var field = form.querySelector('[name="' + name + '"]');
    return field ? field.value : '';
  }

  function onSubmit(form, handler) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      handler(form);
    });
  }

  function showOrderPlaced(data) {
    var receiptUrl = data && data.receiptUrl;
    if (typeof receiptUrl !== 'string' || !RECEIPT_URL.test(receiptUrl)) {
      show(ORDER_TEXT);
      return;
    }
    show('Order ' + receiptUrl.slice(RECEIPT_PREFIX.length) + ' placed. ');
    if (status) {
      var link = document.createElement('a');
      link.setAttribute('href', receiptUrl);
      link.textContent = 'View receipt';
      status.appendChild(link);
    }
  }

  function showRated(data) {
    var average = data && data.averageRating;
    if (typeof average === 'string') {
      show(RATING_TEXT + ' Average rating: ' + average + '.');
    } else {
      show(RATING_TEXT);
    }
  }

  var addForm = document.getElementById('add-item-form');
  if (addForm) {
    onSubmit(addForm, function (form) {
      send(
        '/api/items',
        {
          name: fieldValue(form, 'name'),
          category: fieldValue(form, 'category'),
          price: fieldValue(form, 'price'),
          stock: fieldValue(form, 'stock'),
          description: fieldValue(form, 'description')
        },
        function () {
          location.reload();
        }
      );
    });
  }

  var orderForms = document.querySelectorAll('.order-form');
  for (var i = 0; i < orderForms.length; i += 1) {
    onSubmit(orderForms[i], function (form) {
      send(
        '/api/orders',
        { itemId: form.getAttribute('data-item-id'), quantity: fieldValue(form, 'quantity') },
        showOrderPlaced
      );
    });
  }

  var ratingForms = document.querySelectorAll('.rating-form');
  for (var j = 0; j < ratingForms.length; j += 1) {
    onSubmit(ratingForms[j], function (form) {
      send(
        '/api/ratings',
        { itemId: form.getAttribute('data-item-id'), value: fieldValue(form, 'value') },
        showRated
      );
    });
  }
})();
`;
