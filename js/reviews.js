// Reviews page (S05): write form with one-time invite code, and paginated list.
// Backed by AppSync GraphQL (createReview / listReviews) -> DynamoDB
// (ReviewTable + InviteTable), per js/aws-config.js.

var PAGE_SIZE = 10;
var reviewsState = {
  nextToken: null
};

function graphqlRequest(query, variables) {
  return fetch(AWS_CONFIG.graphqlEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": AWS_CONFIG.apiKey
    },
    body: JSON.stringify({ query: query, variables: variables })
  })
    .then(function (res) {
      return res.json();
    })
    .then(function (body) {
      if (body.errors && body.errors.length) {
        throw body.errors[0];
      }
      return body.data;
    });
}

function fetchReviewsPage(nextToken) {
  var query =
    "query($limit: Int, $nextToken: String) { listReviews(limit: $limit, nextToken: $nextToken) " +
    "{ items { id name message createdAt } nextToken } }";
  return graphqlRequest(query, { limit: PAGE_SIZE, nextToken: nextToken || null }).then(function (data) {
    return data.listReviews;
  });
}

function createReview(code, name, message) {
  var mutation =
    "mutation($code: String!, $name: String!, $message: String!) { " +
    "createReview(code: $code, name: $name, message: $message) { id name message createdAt } }";
  return graphqlRequest(mutation, { code: code, name: name, message: message }).then(function (data) {
    return data.createReview;
  });
}

function formatDate(iso) {
  var d = new Date(iso);
  return d.getFullYear() + "." + String(d.getMonth() + 1).padStart(2, "0") + "." + String(d.getDate()).padStart(2, "0");
}

function reviewItemHtml(r) {
  return (
    '<div class="review-item">' +
    '<div class="review-head">' +
    '<span class="review-name">' + escapeHtml(r.name) + "</span>" +
    '<span class="review-date">' + formatDate(r.createdAt) + "</span>" +
    "</div>" +
    '<div class="review-message">' + escapeHtml(r.message) + "</div>" +
    "</div>"
  );
}

function loadFirstPage() {
  var listEl = document.getElementById("review-list");
  var loadMoreWrap = document.getElementById("load-more-wrap");

  listEl.innerHTML = '<p class="empty-state">불러오는 중...</p>';
  loadMoreWrap.style.display = "none";

  fetchReviewsPage(null)
    .then(function (page) {
      reviewsState.nextToken = page.nextToken;

      if (!page.items.length) {
        listEl.innerHTML = '<p class="empty-state">첫 번째 후기를 남겨 주세요.</p>';
        return;
      }

      listEl.innerHTML = page.items.map(reviewItemHtml).join("");
      loadMoreWrap.style.display = page.nextToken ? "" : "none";
    })
    .catch(function () {
      listEl.innerHTML =
        '<p class="empty-state">목록을 불러오지 못했습니다.</p>' +
        '<div class="load-more-wrap"><button class="btn btn-secondary" id="retry-btn">다시 시도</button></div>';
      var retryBtn = document.getElementById("retry-btn");
      if (retryBtn) {
        retryBtn.addEventListener("click", loadFirstPage);
      }
    });
}

function appendNextPage() {
  var listEl = document.getElementById("review-list");
  var loadMoreWrap = document.getElementById("load-more-wrap");
  var loadMoreBtn = document.getElementById("load-more-btn");

  loadMoreBtn.disabled = true;
  loadMoreBtn.textContent = "불러오는 중...";

  fetchReviewsPage(reviewsState.nextToken)
    .then(function (page) {
      reviewsState.nextToken = page.nextToken;
      page.items.forEach(function (r) {
        var div = document.createElement("div");
        div.innerHTML = reviewItemHtml(r);
        listEl.appendChild(div.firstChild);
      });
      loadMoreWrap.style.display = page.nextToken ? "" : "none";
    })
    .catch(function () {
      // Keep the current list; leave the button enabled so the user can retry.
    })
    .finally(function () {
      loadMoreBtn.disabled = false;
      loadMoreBtn.textContent = "더 보기";
    });
}

document.addEventListener("DOMContentLoaded", function () {
  loadFirstPage();

  document.getElementById("load-more-btn").addEventListener("click", appendNextPage);

  var form = document.getElementById("review-form");
  var submitBtn = document.getElementById("review-submit");
  var msgBox = document.getElementById("review-message-box");

  form.addEventListener("submit", function (e) {
    e.preventDefault();

    var code = form.code.value.trim();
    var name = form.name.value.trim();
    var message = form.message.value.trim();

    var errors = {};
    if (!code) errors.code = "초대 코드를 입력해 주세요.";
    if (name.length < 1 || name.length > 20) errors.name = "이름은 1~20자로 입력해 주세요.";
    if (message.trim().length < 1 || message.length > 200) errors.message = "메시지는 1~200자로 입력해 주세요.";

    ["code", "name", "message"].forEach(function (f) {
      var row = form.querySelector('[data-field="' + f + '"]');
      if (errors[f]) {
        row.classList.add("invalid");
        row.querySelector(".form-error").textContent = errors[f];
      } else {
        row.classList.remove("invalid");
      }
    });

    msgBox.className = "form-message";
    if (Object.keys(errors).length > 0) {
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "등록 중...";

    createReview(code, name, message)
      .then(function () {
        form.reset();
        msgBox.textContent = "후기가 등록되었습니다. 감사합니다!";
        msgBox.className = "form-message show success";
        loadFirstPage();
      })
      .catch(function (err) {
        if (err && err.errorType === "InvalidInviteCode") {
          msgBox.textContent = "유효하지 않은 초대 코드입니다.";
        } else {
          msgBox.textContent = "등록에 실패했습니다. 다시 시도해 주세요.";
        }
        msgBox.className = "form-message show error";
      })
      .finally(function () {
        submitBtn.disabled = false;
        submitBtn.textContent = "남기기";
      });
  });
});
