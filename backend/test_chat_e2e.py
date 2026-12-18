import requests
import time

def test_endpoint(url, msg):
    t0 = time.time()
    print(f"=== Testing {url} ===")
    print(f"User Message: {msg}")
    res = requests.post(url, json={"message": msg}, stream=True, timeout=60)
    print(f"HTTP Status: {res.status_code}")
    assert res.status_code == 200, f"Expected status 200, got {res.status_code}"
    
    tokens = []
    for chunk in res.iter_content(decode_unicode=False):
        if chunk:
            tokens.append(chunk.decode("utf-8"))
    
    full_text = "".join(tokens)
    print(f"Generated ({len(full_text)} chars in {round(time.time() - t0, 2)}s):")
    print(full_text)
    print("=" * 40 + "\n")
    return full_text

if __name__ == "__main__":
    t1 = test_endpoint("http://127.0.0.1:5000/chat", "Who are you in one concise sentence?")
    assert len(t1.strip()) > 10, "Response should not be empty"
    assert "weights are currently not loaded" not in t1, "Must NOT contain old hardcoded mock fallback!"

    t2 = test_endpoint("http://127.0.0.1:5000/api/chat", "Name 3 planets in our solar system.")
    assert len(t2.strip()) > 10, "Response should not be empty"
    assert "weights are currently not loaded" not in t2, "Must NOT contain old hardcoded mock fallback!"

    print("ALL TESTS PASSED SUCCESSFULLY!")
